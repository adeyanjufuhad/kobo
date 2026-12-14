// TASK-05 §5 result.test.ts: succeeded clears, failed refunds once even if repeated 3x,
// webhook then poll with same result -> no change, stuck >24h flagged by ledgerCheck.
import { PollPayoutsResponse } from "@kobo/shared/api";
import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withCommittedTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { createUser, fundWallet, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import { setBankDetails } from "../auth";
import { sendTelegram } from "../bot";
import { getAccountBalance, getBalances, ledgerCheck, systemAccount } from "../ledger";
import {
  clearBankCache,
  getPayout,
  handlePayoutResult,
  pollPendingPayouts,
  requestPayout,
} from "./index";
import { payouts } from "./schema";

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
  vi.mocked(sendTelegram).mockClear();
});

afterEach(async () => {
  const report = await withCommittedTestDb((db) => ledgerCheck(db));
  expect(report.ok).toBe(true);
});

afterAll(async () => {
  await closeTestDb();
});

describe("payouts/result (PAYMENTS.md §6 & §9.10)", () => {
  it("succeeded clears payout_clearing into novac_clearing and notifies vendor once", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 200_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123451234",
        accountName: "MAMA TOLU FOODS",
      });

      const clearingId = await systemAccount("payout_clearing", tx);
      const novacClearingId = await systemAccount("novac_clearing", tx);
      const baseClearing = await getAccountBalance(clearingId, tx);
      const baseNovac = await getAccountBalance(novacClearingId, tx);

      const payout = await requestPayout(vendor.id, 100_000, uuidv7());
      expect(payout.status).toBe("pending");
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(100_000);

      await handlePayoutResult(payout.id, "succeeded");
      expect((await getPayout(vendor.id, payout.id))?.status).toBe("succeeded");
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(0);
      expect((await getAccountBalance(novacClearingId, tx)) - baseNovac).toBe(100_000);
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(100_000);

      expect(sendTelegram).toHaveBeenCalledTimes(1);
      expect(sendTelegram).toHaveBeenCalledWith(
        vendor.id,
        "₦1,000 is on its way to your GTBank ••1234.",
      );
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });

  it("failed returns money exactly once even when the result arrives 3 times (PAYMENTS.md §9.10)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 150_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123451234",
        accountName: "MAMA TOLU FOODS",
      });

      const clearingId = await systemAccount("payout_clearing", tx);
      const baseClearing = await getAccountBalance(clearingId, tx);

      const payout = await requestPayout(vendor.id, 100_000, uuidv7());
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(50_000);

      // Deliver failure 3 times in a row.
      await handlePayoutResult(payout.id, "failed", "bank_declined");
      await handlePayoutResult(payout.id, "failed", "bank_declined");
      await handlePayoutResult(payout.id, "failed", "bank_declined");

      expect((await getPayout(vendor.id, payout.id))?.status).toBe("failed");
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(150_000);
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(0);
      expect(sendTelegram).toHaveBeenCalledTimes(1);
      expect(sendTelegram).toHaveBeenCalledWith(
        vendor.id,
        "Your cash-out didn't go through. The money is back in your Kobo wallet.",
      );
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });

  it("webhook settles payout via onPayoutResult, then poll sees no change; >24h pending flags ledgerCheck", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 300_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123451234",
        accountName: "MAMA TOLU FOODS",
      });

      const app = buildApp();
      const payout = await requestPayout(vendor.id, 80_000, uuidv7());
      expect(payout.status).toBe("pending");

      // Send a Novac payout webhook (authenticated with ?key= when NOVAC_WEBHOOK_SECRET is set).
      const prevSecret = process.env.NOVAC_WEBHOOK_SECRET;
      const prevCron = process.env.CRON_SECRET;
      process.env.NOVAC_WEBHOOK_SECRET = "test-novac-secret";
      process.env.CRON_SECRET = "test-cron-secret";
      try {
        const webhookRes = await app.request("/v1/webhooks/novac?key=test-novac-secret", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            notify: "payout",
            notifyType: "successful",
            data: { reference: payout.id, status: "successful", amount: "800.00" },
          }),
        });
        expect(webhookRes.status).toBe(200);
        expect((await getPayout(vendor.id, payout.id))?.status).toBe("succeeded");

        // Now run the poll cron: already succeeded, so checked=0, changed=0.
        novacFake.setTransfer(payout.id, "succeeded");
        const pollRes = await app.request("/v1/cron/poll-payouts", {
          method: "POST",
          headers: { Authorization: "Bearer test-cron-secret" },
        });
        expect(pollRes.status).toBe(200);
        expect(PollPayoutsResponse.parse(await pollRes.json())).toEqual({
          checked: 0,
          changed: 0,
        });
        expect(sendTelegram).toHaveBeenCalledTimes(1);

        // Unauthorized cron call -> 401.
        const unauthCron = await app.request("/v1/cron/poll-payouts", { method: "POST" });
        expect(unauthCron.status).toBe(401);

        // Create a second payout and age it > 24h -> ledgerCheck flags it.
        const stuck = await requestPayout(vendor.id, 50_000, uuidv7());
        const oldDate = new Date(Date.now() - 25 * 60 * 60 * 1000);
        await tx.update(payouts).set({ createdAt: oldDate }).where(eq(payouts.id, stuck.id));

        const check = await ledgerCheck(tx);
        expect(check.ok).toBe(false);
        expect(check.problems.some((p) => p.includes(stuck.id) && p.includes("24 hours"))).toBe(
          true,
        );

        // Poll picks up the aged pending payout and finalizes it.
        novacFake.setTransfer(stuck.id, "succeeded");
        const pollResult = await pollPendingPayouts(new Date());
        expect(pollResult).toEqual({ checked: 1, changed: 1 });
        expect((await ledgerCheck(tx)).ok).toBe(true);
      } finally {
        if (prevSecret === undefined) delete process.env.NOVAC_WEBHOOK_SECRET;
        else process.env.NOVAC_WEBHOOK_SECRET = prevSecret;
        if (prevCron === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = prevCron;
      }
    });
  });
});
