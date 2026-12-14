// TASK-03 e2e: POST /v1/topups/account, funded Novac webhook arrives, wallet goes up once.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { authHeader, createUser, expectMoneyInvariants, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import { resetRateLimits } from "../auth/middleware";
import { getBalances, ledgerCheck } from "../ledger";
import fundedFixture from "./fixtures/webhook-funded.json";
import type { TopupAccount } from "./service";

vi.mock("./novac", async (orig) => ({
  ...(await orig<typeof import("./novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));

beforeEach(() => {
  novacFake.reset();
  resetRateLimits();
});

afterAll(async () => closeTestDb());

describe("top-up e2e", () => {
  it("creates a virtual account, accepts a funded webhook, credits the wallet once, and passes ledgerCheck", async () => {
    await withTestTx(async (tx) => {
      const app = buildApp();
      const student = await createUser(tx, { role: "student", phone: uniquePhone() });
      const auth = await authHeader(student);

      // 1. Student requests their virtual top-up account.
      const accountRes = await app.request("/v1/topups/account", {
        method: "POST",
        headers: auth,
      });
      expect(accountRes.status).toBe(200);
      const account = (await accountRes.json()) as TopupAccount;
      expect(account).toEqual({
        bankName: "Test NOVAC VA",
        accountNumber: expect.stringMatching(/^\d{10}$/),
        accountName: student.name,
      });
      expect((await getBalances(student.id, tx)).walletKobo).toBe(0);

      // 2. Funded webhook arrives from Novac (and is replayed once to verify idempotency).
      const reference = `NVC-E2E-${student.id.slice(0, 8)}`;
      const amountKobo = 300_000;
      novacFake.setTransaction(reference, {
        amountKobo,
        accountNumber: account.accountNumber,
      });

      const webhookBody = {
        ...fundedFixture,
        data: {
          ...fundedFixture.data,
          amount: 3000,
          chargedAmount: 3000,
          transactionReference: reference,
          transferDetail: {
            ...fundedFixture.data.transferDetail,
            accountNumber: account.accountNumber,
          },
        },
      };

      const prevSecret = process.env.NOVAC_WEBHOOK_SECRET;
      process.env.NOVAC_WEBHOOK_SECRET = "test-novac-secret";
      try {
        for (let i = 0; i < 2; i++) {
          const webhookRes = await app.request("/v1/webhooks/novac?key=test-novac-secret", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(webhookBody),
          });
          expect(webhookRes.status).toBe(200);
        }
      } finally {
        if (prevSecret === undefined) delete process.env.NOVAC_WEBHOOK_SECRET;
        else process.env.NOVAC_WEBHOOK_SECRET = prevSecret;
      }

      // 3. Wallet went up once and ledger invariants hold.
      expect((await getBalances(student.id, tx)).walletKobo).toBe(amountKobo);
      expect(novacFake.fetchTransaction).toHaveBeenCalledTimes(1);

      const check = await ledgerCheck(tx);
      expect(check.ok).toBe(true);
      await expectMoneyInvariants(tx);
    });
  });
});
