// TASK-05 e2e: vendor saves bank, requests payout, Novac webhook marks it succeeded, ledgerCheck ok.
import { PayoutResponse, VendorBankResponse } from "@kobo/shared/api";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import {
  authHeader,
  createUser,
  expectMoneyInvariants,
  fundWallet,
  uniquePhone,
} from "../../../test/fixtures";
import { buildApp } from "../../app";
import { resetRateLimits } from "../auth/middleware";
import { getAccountBalance, getBalances, ledgerCheck, systemAccount } from "../ledger";
import payoutOkFixture from "../payments/fixtures/webhook-payout-successful.json";
import { clearBankCache } from "./index";

vi.mock("../payments/novac", async (orig) => ({
  ...(await orig<typeof import("../payments/novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));

vi.mock("../bot", async (orig) => ({
  ...(await orig<typeof import("../bot")>()),
  sendTelegram: vi.fn(async () => "sent" as const),
}));

beforeEach(() => {
  novacFake.reset();
  clearBankCache();
  resetRateLimits();
});

afterAll(async () => closeTestDb());

describe("payouts cash-out e2e", () => {
  it("saves vendor bank, creates payout, settles via Novac webhook, and passes ledgerCheck", async () => {
    await withTestTx(async (tx) => {
      const app = buildApp();
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 300_000);

      const clearingId = await systemAccount("payout_clearing", tx);
      const clearingBefore = await getAccountBalance(clearingId, tx);

      const auth = await authHeader(vendor);
      const jsonHeaders = { "Content-Type": "application/json", ...auth };

      // 1. Vendor saves bank details.
      const bankRes = await app.request("/v1/vendor/bank", {
        method: "PUT",
        headers: jsonHeaders,
        body: JSON.stringify({ bankCode: "058", accountNumber: "0123456789" }),
      });
      expect(bankRes.status).toBe(200);
      expect(VendorBankResponse.parse(await bankRes.json())).toEqual({
        bankCode: "058",
        bankName: "GTBank",
        accountNumberLast4: "6789",
        accountName: "MAMA TOLU FOODS",
      });

      // 2. Vendor requests a cash-out.
      const payoutRes = await app.request("/v1/payouts", {
        method: "POST",
        headers: { ...jsonHeaders, "Idempotency-Key": uuidv7() },
        body: JSON.stringify({ amountKobo: 150_000 }),
      });
      expect(payoutRes.status).toBe(201);
      const { payout } = PayoutResponse.parse(await payoutRes.json());
      expect(payout.status).toBe("pending");
      expect(payout.amountKobo).toBe(150_000);
      expect(payout.accountNumberLast4).toBe("6789");
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(150_000);
      expect((await getAccountBalance(clearingId, tx)) - clearingBefore).toBe(150_000);

      // 3. Novac "payout successful" webhook arrives.
      const prevSecret = process.env.NOVAC_WEBHOOK_SECRET;
      process.env.NOVAC_WEBHOOK_SECRET = "test-novac-secret";
      try {
        const webhookBody = {
          ...payoutOkFixture,
          data: {
            ...payoutOkFixture.data,
            reference: payout.id,
            amount: "1500.00",
            status: "successful",
          },
        };
        const webhookRes = await app.request("/v1/webhooks/novac?key=test-novac-secret", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(webhookBody),
        });
        expect(webhookRes.status).toBe(200);
      } finally {
        if (prevSecret === undefined) delete process.env.NOVAC_WEBHOOK_SECRET;
        else process.env.NOVAC_WEBHOOK_SECRET = prevSecret;
      }

      // 4. Payout is now succeeded and ledger invariants hold.
      const getRes = await app.request(`/v1/payouts/${payout.id}`, { headers: auth });
      expect(getRes.status).toBe(200);
      const { payout: finalPayout } = PayoutResponse.parse(await getRes.json());
      expect(finalPayout.status).toBe("succeeded");

      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(150_000);
      expect((await getAccountBalance(clearingId, tx)) - clearingBefore).toBe(0);

      const check = await ledgerCheck(tx);
      expect(check.ok).toBe(true);
      await expectMoneyInvariants(tx);
    });
  });
});
