// TASK-05 §5 novac-failure.test.ts: unavailable returns money + 503; timeout stays pending then poll succeeds.
import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withCommittedTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { authHeader, createUser, fundWallet, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import { setBankDetails } from "../auth";
import { getAccountBalance, getBalances, ledgerCheck, systemAccount } from "../ledger";
import { NovacError } from "../payments";
import { clearBankCache, getPayout, pollPendingPayouts, requestPayout } from "./index";
import { payouts } from "./schema";

vi.mock("../payments/novac", async (orig) => ({
  ...(await orig<typeof import("../payments/novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));

vi.mock("../bot", async (orig) => ({
  ...(await orig<typeof import("../bot")>()),
  sendTelegram: vi.fn(async () => "not_linked" as const),
}));

beforeEach(() => {
  novacFake.reset();
  clearBankCache();
});

afterEach(async () => {
  const report = await withCommittedTestDb((db) => ledgerCheck(db));
  expect(report.ok).toBe(true);
});

afterAll(async () => {
  await closeTestDb();
});

describe("payouts/novac-failure", () => {
  it("returns money to wallet and responds 503 novac_unavailable when initiateTransfer throws unavailable", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 120_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456789",
        accountName: "MAMA TOLU FOODS",
      });

      const clearingId = await systemAccount("payout_clearing", tx);
      const baseClearing = await getAccountBalance(clearingId, tx);

      novacFake.fail("initiateTransfer", "unavailable");

      const app = buildApp();
      const res = await app.request("/v1/payouts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": uuidv7(),
          ...(await authHeader(vendor)),
        },
        body: JSON.stringify({ amountKobo: 80_000 }),
      });

      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ error: { code: "novac_unavailable" } });

      // Money was returned to the vendor's wallet and clearing is back to baseline.
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(120_000);
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(0);

      const list = await getPayout(vendor.id);
      expect(list).toHaveLength(1);
      expect(list[0]!.status).toBe("failed");
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });

  it("an unclear error after Novac accepted the transfer never refunds (no double pay)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 120_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456789",
        accountName: "MAMA TOLU FOODS",
      });
      // Novac took the transfer, then its gateway answered 502.
      novacFake.initiateTransfer.mockImplementationOnce(async (input) => {
        novacFake.setTransfer(input.reference, "pending");
        throw new NovacError("unavailable", "/api/v1/transfers answered 502");
      });

      const payout = await requestPayout(vendor.id, 80_000, uuidv7());
      expect(payout.status).toBe("pending");
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(40_000);

      // And if Novac already finished it, that result is applied once.
      const vendor2 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor2.id, 120_000);
      await setBankDetails(vendor2.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456780",
        accountName: "SEUN PRINTING",
      });
      novacFake.initiateTransfer.mockImplementationOnce(async (input) => {
        novacFake.setTransfer(input.reference, "succeeded");
        throw new NovacError("unavailable", "/api/v1/transfers unreachable");
      });
      const done = await requestPayout(vendor2.id, 50_000, uuidv7());
      expect(done.status).toBe("succeeded");
      expect((await getBalances(vendor2.id, tx)).walletKobo).toBe(70_000);
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });

  it("keeps payout pending on initiateTransfer timeout, then pollPendingPayouts settles it", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 120_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456789",
        accountName: "MAMA TOLU FOODS",
      });

      const clearingId = await systemAccount("payout_clearing", tx);
      const baseClearing = await getAccountBalance(clearingId, tx);

      // Simulate a timeout on initiateTransfer (Novac may have accepted it).
      novacFake.initiateTransfer.mockRejectedValueOnce(
        new NovacError("unavailable", "/api/v1/transfers timed out"),
      );

      const payout = await requestPayout(vendor.id, 75_000, uuidv7());
      expect(payout.status).toBe("pending");
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(45_000);
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(75_000);
      expect((await ledgerCheck(tx)).ok).toBe(true);

      // Too fresh (< 2 min): poll skips it.
      novacFake.setTransfer(payout.id, "succeeded");
      expect(await pollPendingPayouts(new Date())).toEqual({ checked: 0, changed: 0 });
      expect((await getPayout(vendor.id, payout.id))?.status).toBe("pending");

      // Age past 2 minutes: poll checks Novac and marks succeeded.
      const threeMinAgo = new Date(Date.now() - 3 * 60 * 1000);
      await tx.update(payouts).set({ createdAt: threeMinAgo }).where(eq(payouts.id, payout.id));

      expect(await pollPendingPayouts(new Date())).toEqual({ checked: 1, changed: 1 });
      expect((await getPayout(vendor.id, payout.id))?.status).toBe("succeeded");
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(0);
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });
});
