// TASK-05 §5 request.test.ts: validation errors, wallet -> payout_clearing, idempotency (PAYMENTS §9.10).
import { PayoutResponse, PayoutsListResponse } from "@kobo/shared/api";
import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withCommittedTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { authHeader, createUser, fundWallet, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import { setBankDetails } from "../auth";
import { getAccountBalance, getBalances, ledgerCheck, systemAccount } from "../ledger";
import { journals } from "../ledger/schema";
import { clearBankCache, requestPayout } from "./index";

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

describe("payouts/request (PAYMENTS.md §6 & §9.10)", () => {
  it("on live keys, refuses before any money moves until payouts are switched on", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 100_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456789",
        accountName: "MAMA TOLU FOODS",
      });
      vi.stubEnv("NOVAC_PUBLIC_KEY", "nc_livepk_FAKE");
      vi.stubEnv("NOVAC_SECRET_KEY", "nc_livesk_FAKE");
      vi.stubEnv("LIVE_PAYOUTS", "");
      try {
        await expect(requestPayout(vendor.id, 50_000, uuidv7())).rejects.toMatchObject({
          code: "unavailable",
          message: expect.stringContaining("Cash-outs aren't open yet"),
        });
        expect((await getBalances(vendor.id)).walletKobo).toBe(100_000);
        expect(novacFake.initiateTransfer).not.toHaveBeenCalled();

        vi.stubEnv("LIVE_PAYOUTS", "1");
        await requestPayout(vendor.id, 50_000, uuidv7());
        expect((await getBalances(vendor.id)).walletKobo).toBe(50_000);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  it("enforces vendor role, not frozen, bank set, minimum ₦500, sufficient funds, and Idempotency-Key", async () => {
    await withTestTx(async (tx) => {
      const student = await createUser(tx, { role: "student", phone: uniquePhone() });
      const frozenVendor = await createUser(tx, {
        role: "vendor",
        frozen: true,
        phone: uniquePhone(),
      });
      const noBankVendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 100_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456789",
        accountName: "MAMA TOLU FOODS",
      });

      const app = buildApp();

      // Missing Idempotency-Key -> 400 invalid_input
      const noKey = await app.request("/v1/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader(vendor)) },
        body: JSON.stringify({ amountKobo: 50_000 }),
      });
      expect(noKey.status).toBe(400);
      expect(await noKey.json()).toMatchObject({ error: { code: "invalid_input" } });

      // Student -> 403 forbidden
      const asStudent = await app.request("/v1/payouts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": uuidv7(),
          ...(await authHeader(student)),
        },
        body: JSON.stringify({ amountKobo: 50_000 }),
      });
      expect(asStudent.status).toBe(403);
      expect(await asStudent.json()).toMatchObject({ error: { code: "forbidden" } });

      // Frozen vendor -> 403 account_frozen
      const asFrozen = await app.request("/v1/payouts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": uuidv7(),
          ...(await authHeader(frozenVendor)),
        },
        body: JSON.stringify({ amountKobo: 50_000 }),
      });
      expect(asFrozen.status).toBe(403);
      expect(await asFrozen.json()).toMatchObject({ error: { code: "account_frozen" } });

      // Bank not set -> 409 bank_not_set
      const noBank = await app.request("/v1/payouts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": uuidv7(),
          ...(await authHeader(noBankVendor)),
        },
        body: JSON.stringify({ amountKobo: 50_000 }),
      });
      expect(noBank.status).toBe(409);
      expect(await noBank.json()).toMatchObject({ error: { code: "bank_not_set" } });

      // Below ₦500 (50_000 kobo) -> 400 payout_too_small
      const tooSmall = await app.request("/v1/payouts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": uuidv7(),
          ...(await authHeader(vendor)),
        },
        body: JSON.stringify({ amountKobo: 49_900 }),
      });
      expect(tooSmall.status).toBe(400);
      expect(await tooSmall.json()).toMatchObject({ error: { code: "payout_too_small" } });

      // Above wallet balance -> 409 insufficient_funds
      const tooBig = await app.request("/v1/payouts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": uuidv7(),
          ...(await authHeader(vendor)),
        },
        body: JSON.stringify({ amountKobo: 150_000 }),
      });
      expect(tooBig.status).toBe(409);
      expect(await tooBig.json()).toMatchObject({ error: { code: "insufficient_funds" } });

      expect(novacFake.initiateTransfer).not.toHaveBeenCalled();
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });

  it("moves wallet -> payout_clearing, makes one payout for duplicate keys (9.10), and two for different keys", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const otherVendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 300_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456789",
        accountName: "MAMA TOLU FOODS",
      });

      const clearingId = await systemAccount("payout_clearing", tx);
      const baseClearing = await getAccountBalance(clearingId, tx);

      const app = buildApp();
      const headers = await authHeader(vendor);
      const key1 = uuidv7();

      // First request with key1 -> 201 pending, moves ₦1,000 from wallet to payout_clearing.
      const res1 = await app.request("/v1/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key1, ...headers },
        body: JSON.stringify({ amountKobo: 100_000 }),
      });
      expect(res1.status).toBe(201);
      const { payout: p1 } = PayoutResponse.parse(await res1.json());
      expect(p1).toMatchObject({
        status: "pending",
        amountKobo: 100_000,
        bankName: "GTBank",
        accountNumberLast4: "6789",
      });

      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(200_000);
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(100_000);
      expect(novacFake.initiateTransfer).toHaveBeenCalledTimes(1);

      // Same idempotency key again -> returns the exact same payout, no second journal or Novac call.
      const p1Repeat = await requestPayout(vendor.id, 100_000, key1);
      expect(p1Repeat.id).toBe(p1.id);
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(200_000);
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(100_000);
      expect(novacFake.initiateTransfer).toHaveBeenCalledTimes(1);

      const payoutJournals1 = await tx.select().from(journals).where(eq(journals.ref, p1.id));
      expect(payoutJournals1).toHaveLength(1);

      // Different idempotency key -> creates a second payout.
      const key2 = uuidv7();
      const p2 = await requestPayout(vendor.id, 60_000, key2);
      expect(p2.id).not.toBe(p1.id);
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(140_000);
      expect((await getAccountBalance(clearingId, tx)) - baseClearing).toBe(160_000);
      expect(novacFake.initiateTransfer).toHaveBeenCalledTimes(2);

      // GET /v1/payouts and GET /v1/payouts/:id (owner only).
      const listRes = await app.request("/v1/payouts", { headers });
      expect(listRes.status).toBe(200);
      const list = PayoutsListResponse.parse(await listRes.json());
      expect(list.items.map((i) => i.id)).toEqual([p2.id, p1.id]);

      const getRes = await app.request(`/v1/payouts/${p1.id}`, { headers });
      expect(getRes.status).toBe(200);
      expect(PayoutResponse.parse(await getRes.json()).payout.id).toBe(p1.id);

      const otherRes = await app.request(`/v1/payouts/${p1.id}`, {
        headers: await authHeader(otherVendor),
      });
      expect(otherRes.status).toBe(404);

      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });
});
