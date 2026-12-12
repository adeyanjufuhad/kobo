// TASK-04 §6 summary.test.ts: the vendor's day is a Lagos day (UTC+1).
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  authHeader,
  createUser,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import { buildApp } from "../../app";
import { resetRateLimits } from "../auth/middleware";
import { getVendorSummary, lagosDay, settleTokens } from "./service";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));
beforeEach(() => resetRateLimits());
afterAll(async () => closeTestDb());

describe("vendor summary", () => {
  it("lagosDay runs midnight to midnight in Lagos", () => {
    const { start, end } = lagosDay("2026-12-14");
    expect(start.toISOString()).toBe("2026-12-13T23:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-14T23:00:00.000Z");
  });

  it("23:30 and 00:30 Lagos fall on different days", async () => {
    await withTestTx(async (tx) => {
      const issued = new Date("2026-12-14T12:00:00Z");
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx, { now: issued });
      const late = payOffline(a.state, a.device.privateKey, vendor, 30_000, issued);
      const early = payOffline(late.state, a.device.privateKey, vendor, 20_000, issued);

      await settleTokens([late.token], { userId: vendor.id }, new Date("2026-12-14T22:30:00Z"));
      await settleTokens([early.token], { userId: a.payer.id }, new Date("2026-12-14T23:30:00Z"));

      expect(await getVendorSummary(vendor.id, "2026-12-14")).toEqual({
        date: "2026-12-14",
        count: 1,
        salesKobo: 30_000,
        feesKobo: 150,
        netKobo: 29_850,
        pendingKnownKobo: 0,
      });
      // Uploaded by the payer first: "pending known" for the vendor's phone.
      expect(await getVendorSummary(vendor.id, "2026-12-15")).toEqual({
        date: "2026-12-15",
        count: 1,
        salesKobo: 20_000,
        feesKobo: 100,
        netKobo: 19_900,
        pendingKnownKobo: 20_000,
      });
    });
  });

  it("GET /v1/vendor/summary is for vendors and checks the date", async () => {
    await withTestTx(async (tx) => {
      const app = buildApp();
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const student = await createUser(tx, { phone: uniquePhone() });
      const ok = await app.request("/v1/vendor/summary?date=2026-12-14", {
        headers: await authHeader(vendor),
      });
      expect(await ok.json()).toEqual({
        date: "2026-12-14",
        count: 0,
        salesKobo: 0,
        feesKobo: 0,
        netKobo: 0,
        pendingKnownKobo: 0,
      });
      const bad = await app.request("/v1/vendor/summary?date=14-12-2026", {
        headers: await authHeader(vendor),
      });
      expect(bad.status).toBe(400);
      const forbidden = await app.request("/v1/vendor/summary", {
        headers: await authHeader(student),
      });
      expect(forbidden.status).toBe(403);
    });
  });
});
