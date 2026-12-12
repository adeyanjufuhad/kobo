// TASK-04 §6 allowances.test.ts; PAYMENTS.md §9 item 9 (close releases exactly amount − settled).
import { ALLOWANCE_TTL_SECONDS, SETTLEMENT_GRACE_SECONDS } from "@kobo/engine";
import type { AllowanceResponse } from "@kobo/shared/api";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  authHeader,
  createDevice,
  createUser,
  expectMoneyInvariants,
  fundWallet,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import { buildApp } from "../../app";
import { ApiError } from "../../lib/errors";
import { resetRateLimits } from "../auth/middleware";
import { getBalances } from "../ledger";
import { closeAllowance, issueAllowance, openAllowanceSummary, releaseExpired } from "./service";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));

beforeEach(() => resetRateLimits());
afterAll(async () => closeTestDb());

const DAY = 24 * 60 * 60 * 1000;

async function rejects(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error("expected an ApiError");
}

describe("allowances", () => {
  it("issue moves the amount from the wallet into offline_reserved", async () => {
    await withTestTx(async (tx) => {
      const { payer, allowanceId } = await issueTestAllowance(tx, {
        fundKobo: 500_000,
        amountKobo: 200_000,
      });
      expect(await getBalances(payer.id, tx)).toEqual({
        walletKobo: 300_000,
        offlineReservedKobo: 200_000,
      });
      const open = await openAllowanceSummary(payer.id);
      expect(open.map((a) => [a.allowanceId, a.amountKobo, a.settledKobo])).toEqual([
        [allowanceId, 200_000, 0],
      ]);
      await expectMoneyInvariants(tx);
    });
  });

  it("refuses more than ₦5,000 with 400 allowance_too_large", async () => {
    await withTestTx(async (tx) => {
      const payer = await createUser(tx, { phone: uniquePhone() });
      const { deviceId } = await createDevice(tx, payer.id);
      await fundWallet(tx, payer.id, 900_000);
      const err = await rejects(issueAllowance(payer.id, deviceId, 500_001));
      expect([err.status, err.code]).toEqual([400, "allowance_too_large"]);
    });
  });

  it("refuses more than the wallet holds with 409 insufficient_funds, and moves nothing", async () => {
    await withTestTx(async (tx) => {
      const payer = await createUser(tx, { phone: uniquePhone() });
      const { deviceId } = await createDevice(tx, payer.id);
      await fundWallet(tx, payer.id, 100_000);
      const err = await rejects(issueAllowance(payer.id, deviceId, 200_000));
      expect([err.status, err.code]).toEqual([409, "insufficient_funds"]);
      expect(await getBalances(payer.id, tx)).toEqual({
        walletKobo: 100_000,
        offlineReservedKobo: 0,
      });
      expect(await openAllowanceSummary(payer.id)).toEqual([]);
      await expectMoneyInvariants(tx);
    });
  });

  it("refuses a second open allowance on the same phone with 409 and its id", async () => {
    await withTestTx(async (tx) => {
      const { payer, device, allowanceId } = await issueTestAllowance(tx);
      const err = await rejects(issueAllowance(payer.id, device.deviceId, 50_000));
      expect([err.status, err.code, err.extra]).toEqual([409, "allowance_open", { allowanceId }]);
    });
  });

  it("refuses a device that isn't the user's with 404", async () => {
    await withTestTx(async (tx) => {
      const payer = await createUser(tx, { phone: uniquePhone() });
      const other = await createUser(tx, { phone: uniquePhone() });
      const { deviceId } = await createDevice(tx, other.id);
      await fundWallet(tx, payer.id, 100_000);
      const err = await rejects(issueAllowance(payer.id, deviceId, 50_000));
      expect([err.status, err.code]).toEqual([404, "not_found"]);
    });
  });

  it("close settles the log and releases exactly amount − settled (§9.9)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx, { fundKobo: 500_000, amountKobo: 200_000 });
      const one = payOffline(a.state, a.device.privateKey, vendor, 80_000);
      const two = payOffline(one.state, a.device.privateKey, vendor, 50_000);

      const closed = await closeAllowance(a.payer.id, a.allowanceId, [one.token, two.token]);
      expect(closed.settledKobo).toBe(130_000);
      expect(closed.releasedKobo).toBe(70_000);
      expect(closed.results.map((r) => r.status)).toEqual(["settled", "settled"]);
      expect(await getBalances(a.payer.id, tx)).toEqual({
        walletKobo: 370_000,
        offlineReservedKobo: 0,
      });
      // Fees: 80,000 → 400 and 50,000 → 250 (PAYMENTS.md §2.3).
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(129_350);
      expect(await openAllowanceSummary(a.payer.id)).toEqual([]);
      await expectMoneyInvariants(tx);
    });
  });

  it("closing twice gives the same amounts and releases once", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx, { fundKobo: 300_000, amountKobo: 200_000 });
      const one = payOffline(a.state, a.device.privateKey, vendor, 80_000);
      const first = await closeAllowance(a.payer.id, a.allowanceId, [one.token]);
      const second = await closeAllowance(a.payer.id, a.allowanceId, [one.token]);
      expect([second.releasedKobo, second.settledKobo]).toEqual([
        first.releasedKobo,
        first.settledKobo,
      ]);
      expect(second.results.map((r) => r.status)).toEqual(["duplicate"]);
      expect((await getBalances(a.payer.id, tx)).walletKobo).toBe(100_000 + 120_000);
      await expectMoneyInvariants(tx);
    });
  });

  it("only the owner can close", async () => {
    await withTestTx(async (tx) => {
      const a = await issueTestAllowance(tx);
      const stranger = await createUser(tx, { phone: uniquePhone() });
      const err = await rejects(closeAllowance(stranger.id, a.allowanceId, []));
      expect(err.status).toBe(404);
    });
  });

  it("the release cron only releases after expiry plus the 7-day grace", async () => {
    await withTestTx(async (tx) => {
      const issuedAt = new Date(Date.now() - 9 * DAY);
      const a = await issueTestAllowance(tx, {
        fundKobo: 300_000,
        amountKobo: 200_000,
        now: issuedAt,
      });
      const graceEnds =
        issuedAt.getTime() + (ALLOWANCE_TTL_SECONDS + SETTLEMENT_GRACE_SECONDS) * 1000;

      await releaseExpired(new Date(graceEnds - 60_000));
      expect((await getBalances(a.payer.id, tx)).offlineReservedKobo).toBe(200_000);

      const run = await releaseExpired(new Date(graceEnds + 60_000));
      expect(run.released).toBeGreaterThanOrEqual(1);
      expect(await getBalances(a.payer.id, tx)).toEqual({
        walletKobo: 300_000,
        offlineReservedKobo: 0,
      });
      // Running it again releases nothing more.
      await releaseExpired(new Date(graceEnds + 120_000));
      expect((await getBalances(a.payer.id, tx)).walletKobo).toBe(300_000);
      await expectMoneyInvariants(tx);
    });
  });

  it("POST /v1/allowances: 201 with a signed allowance, then 409 with allowanceId", async () => {
    await withTestTx(async (tx) => {
      const app = buildApp();
      const payer = await createUser(tx, { phone: uniquePhone() });
      const { deviceId } = await createDevice(tx, payer.id);
      await fundWallet(tx, payer.id, 300_000);
      const send = async () =>
        app.request("/v1/allowances", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await authHeader(payer)) },
          body: JSON.stringify({ deviceId, amountKobo: 200_000 }),
        });
      const first = (await (await send()).json()) as AllowanceResponse;
      expect(first).toMatchObject({ amountKobo: 200_000, maxPaymentKobo: 200_000 });
      expect(first.allowance).toMatch(/^KOBO1\./);

      const again = await send();
      expect(again.status).toBe(409);
      expect(await again.json()).toMatchObject({
        error: { code: "allowance_open" },
        allowanceId: first.allowanceId,
      });

      const current = await app.request(`/v1/allowances/current?deviceId=${deviceId}`, {
        headers: await authHeader(payer),
      });
      expect(await current.json()).toMatchObject({
        allowanceId: first.allowanceId,
        allowance: first.allowance,
        settledKobo: 0,
      });
    });
  });

  it("POST /v1/allowances is for students only, and the cron needs CRON_SECRET", async () => {
    await withTestTx(async (tx) => {
      const app = buildApp();
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const res = await app.request("/v1/allowances", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader(vendor)) },
        body: JSON.stringify({
          deviceId: "00000000-0000-0000-0000-000000000000",
          amountKobo: 50_000,
        }),
      });
      expect(res.status).toBe(403);
      process.env.CRON_SECRET = "test-cron-secret";
      const noAuth = await app.request("/v1/cron/release-allowances", { method: "POST" });
      expect(noAuth.status).toBe(401);
      const ok = await app.request("/v1/cron/release-allowances", {
        method: "POST",
        headers: { Authorization: "Bearer test-cron-secret" },
      });
      expect(ok.status).toBe(200);
    });
  });
});
