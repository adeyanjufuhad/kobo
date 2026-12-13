// TASK-04 §6 settle.test.ts; PAYMENTS.md §9 item 6 (payer and vendor upload the same token).
import { ALLOWANCE_TTL_SECONDS, SETTLEMENT_GRACE_SECONDS } from "@kobo/engine";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  authHeader,
  createUser,
  expectMoneyInvariants,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import { buildApp } from "../../app";
import { getUser } from "../auth";
import { resetRateLimits } from "../auth/middleware";
import { getAccountBalance, getBalances, systemAccount } from "../ledger";
import { settleTokens } from "./service";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));

beforeEach(() => resetRateLimits());
afterAll(async () => closeTestDb());

describe("settlement", () => {
  it("pays the vendor P − fee and the fee account the fee", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx, { fundKobo: 300_000, amountKobo: 200_000 });
      const fees = await systemAccount("kobo_fees", tx);
      const feesBefore = await getAccountBalance(fees, tx);
      const { token } = payOffline(a.state, a.device.privateKey, vendor, 80_000);

      const [result] = await settleTokens([token], { userId: vendor.id, pendingCount: 0 });
      expect(result).toEqual({
        token,
        status: "settled",
        allowanceId: a.allowanceId,
        seq: 1,
        amountKobo: 80_000,
      });
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(79_600);
      expect(await getBalances(a.payer.id, tx)).toEqual({
        walletKobo: 100_000,
        offlineReservedKobo: 120_000,
      });
      expect((await getAccountBalance(fees, tx)) - feesBefore).toBe(400);
      expect((await getUser(a.payer.id, tx))?.frozen).toBe(false);
      await expectMoneyInvariants(tx);
    });
  });

  it("settles once when the payer and the vendor both upload the token (§9.6)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx);
      const { token } = payOffline(a.state, a.device.privateKey, vendor, 80_000);

      const [byPayer] = await settleTokens([token], { userId: a.payer.id });
      const [byVendor] = await settleTokens([token], { userId: vendor.id });
      const [again] = await settleTokens([token], { userId: vendor.id });
      expect([byPayer?.status, byVendor?.status, again?.status]).toEqual([
        "settled",
        "duplicate",
        "duplicate",
      ]);
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(79_600);
      await expectMoneyInvariants(tx);
    });
  });

  it("returns results in input order, one per token", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx);
      const one = payOffline(a.state, a.device.privateKey, vendor, 30_000);
      const two = payOffline(one.state, a.device.privateKey, vendor, 20_000);
      const results = await settleTokens([two.token, "KOBO1.nope", one.token], {
        userId: vendor.id,
      });
      expect(results.map((r) => [r.status, "seq" in r ? r.seq : null])).toEqual([
        ["settled", 2],
        ["invalid", null],
        ["settled", 1],
      ]);
      await expectMoneyInvariants(tx);
    });
  });

  it("rejects a tampered token and moves nothing", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx);
      const { token } = payOffline(a.state, a.device.privateKey, vendor, 80_000);
      const i = token.length - 10;
      const tampered = token.slice(0, i) + (token[i] === "A" ? "B" : "A") + token.slice(i + 1);
      const [result] = await settleTokens([tampered], { userId: vendor.id });
      expect(result?.status).toBe("invalid");
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(0);
      await expectMoneyInvariants(tx);
    });
  });

  it("rejects a token whose allowance the server never issued (unknown_allowance)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      // Issue and pay in a savepoint we roll back, so the token is valid but its allowance is gone.
      let token = "";
      try {
        await tx.transaction(async (inner) => {
          const a = await issueTestAllowance(inner);
          token = payOffline(a.state, a.device.privateKey, vendor, 80_000).token;
          throw new Error("rollback");
        });
      } catch {
        // rolled back on purpose
      }
      const [result] = await settleTokens([token], { userId: vendor.id });
      expect(result).toEqual({ token, status: "invalid", reason: "unknown_allowance" });
    });
  });

  it("rejects tokens uploaded after expiry plus the grace period (too_late)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const issuedAt = new Date(Date.now() - 60_000);
      const a = await issueTestAllowance(tx, { now: issuedAt });
      const { token } = payOffline(a.state, a.device.privateKey, vendor, 80_000);
      const late = new Date(
        issuedAt.getTime() + (ALLOWANCE_TTL_SECONDS + SETTLEMENT_GRACE_SECONDS + 60) * 1000,
      );
      const [result] = await settleTokens([token], { userId: vendor.id }, late);
      expect(result).toEqual({ token, status: "invalid", reason: "too_late" });
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(0);
    });
  });

  it("POST /v1/settlements validates the batch and records the vendor's sync", async () => {
    await withTestTx(async (tx) => {
      const app = buildApp();
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx);
      const { token } = payOffline(a.state, a.device.privateKey, vendor, 80_000);
      const headers = { "Content-Type": "application/json", ...(await authHeader(vendor)) };

      const empty = await app.request("/v1/settlements", {
        method: "POST",
        headers,
        body: JSON.stringify({ tokens: [] }),
      });
      expect(empty.status).toBe(400);
      const tooLong = await app.request("/v1/settlements", {
        method: "POST",
        headers,
        body: JSON.stringify({ tokens: ["x".repeat(1001)] }),
      });
      expect(tooLong.status).toBe(400);

      const ok = await app.request("/v1/settlements", {
        method: "POST",
        headers: { ...headers, "X-Kobo-Pending-Count": "2" },
        body: JSON.stringify({ tokens: [token] }),
      });
      expect(ok.status).toBe(200);
      expect(await ok.json()).toEqual({
        results: [
          { token, status: "settled", allowanceId: a.allowanceId, seq: 1, amountKobo: 80_000 },
        ],
      });
      await expectMoneyInvariants(tx);
    });
  });
});
