// TASK-05 §5 bank.test.ts: bank list 24h cache, invalid account -> 400, account name stored, last 4 only.
import { BanksResponse, VendorBankResponse } from "@kobo/shared/api";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withCommittedTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { authHeader, createUser, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import { getBankDetails } from "../auth";
import { ledgerCheck } from "../ledger";
import { clearBankCache } from "./index";

vi.mock("../payments/novac", async (orig) => ({
  ...(await orig<typeof import("../payments/novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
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

describe("payouts/bank", () => {
  it("caches GET /v1/banks in memory for 24h", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const app = buildApp();
      const headers = await authHeader(vendor);

      const r1 = await app.request("/v1/banks", { headers });
      expect(r1.status).toBe(200);
      const b1 = BanksResponse.parse(await r1.json());
      expect(b1.banks).toEqual([
        { code: "058", name: "GTBank" },
        { code: "044", name: "Access Bank" },
      ]);

      const r2 = await app.request("/v1/banks", { headers });
      expect(r2.status).toBe(200);
      expect(novacFake.listPayoutBanks).toHaveBeenCalledTimes(1);
    });
  });

  it("refuses invalid account number or unknown bank code with 400", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const app = buildApp();
      const headers = { "Content-Type": "application/json", ...(await authHeader(vendor)) };

      const badNum = await app.request("/v1/vendor/bank", {
        method: "PUT",
        headers,
        body: JSON.stringify({ bankCode: "058", accountNumber: "12345" }),
      });
      expect(badNum.status).toBe(400);
      expect(await badNum.json()).toMatchObject({ error: { code: "invalid_input" } });

      const badBank = await app.request("/v1/vendor/bank", {
        method: "PUT",
        headers,
        body: JSON.stringify({ bankCode: "999", accountNumber: "0123456789" }),
      });
      expect(badBank.status).toBe(400);
      expect(await badBank.json()).toMatchObject({ error: { code: "invalid_input" } });
    });
  });

  it("resolves and stores account name and returns only the last 4 digits (SEC-2)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const app = buildApp();
      const headers = { "Content-Type": "application/json", ...(await authHeader(vendor)) };

      const res = await app.request("/v1/vendor/bank", {
        method: "PUT",
        headers,
        body: JSON.stringify({ bankCode: "058", accountNumber: "0123456789" }),
      });
      expect(res.status).toBe(200);
      const rawText = await res.text();
      expect(rawText).not.toContain("0123456789");

      const body = VendorBankResponse.parse(JSON.parse(rawText));
      expect(body).toEqual({
        bankCode: "058",
        bankName: "GTBank",
        accountNumberLast4: "6789",
        accountName: "MAMA TOLU FOODS",
      });

      const saved = await getBankDetails(vendor.id);
      expect(saved).toEqual({
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456789",
        accountName: "MAMA TOLU FOODS",
      });
    });
  });

  it("still saves bank details with accountName=null if Novac cannot resolve the account name", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      novacFake.fail("resolveAccountName", "not_found");

      const app = buildApp();
      const res = await app.request("/v1/vendor/bank", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...(await authHeader(vendor)) },
        body: JSON.stringify({ bankCode: "044", accountNumber: "9876543210" }),
      });
      expect(res.status).toBe(200);
      const body = VendorBankResponse.parse(await res.json());
      expect(body).toEqual({
        bankCode: "044",
        bankName: "Access Bank",
        accountNumberLast4: "3210",
        accountName: null,
      });
    });
  });
});
