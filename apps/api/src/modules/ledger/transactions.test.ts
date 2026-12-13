import { MeResponse, TransactionsResponse } from "@kobo/shared/api";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withCommittedTestDb, withTestTx } from "../../../test/db";
import {
  authHeader,
  createUser,
  fundWallet,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import { buildApp } from "../../app";
import { settleTokens } from "../settlement";
import { journals } from "./schema";
import { ledgerCheck, listTransactions, postJournal, systemAccount, userAccount } from "./service";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));

afterEach(async () => {
  const report = await withCommittedTestDb((db) => ledgerCheck(db));
  expect(report.ok).toBe(true);
});

afterAll(async () => {
  await closeTestDb();
});

describe("ledger/transactions and /me balances", () => {
  it("lists transactions newest first with labels and supports `before` paging", async () => {
    await withTestTx(async (tx) => {
      const student = await createUser(tx, {
        name: "Tolu Adebayo",
        role: "student",
        phone: uniquePhone(),
      });
      const vendor = await createUser(tx, {
        name: "Mama Tolu",
        role: "vendor",
        businessName: "Mama Tolu",
        phone: uniquePhone(),
      });

      const clearing = await systemAccount("novac_clearing", tx);
      const fees = await systemAccount("kobo_fees", tx);
      const sWallet = await userAccount(student.id, "wallet", tx);
      const sReserved = await userAccount(student.id, "offline_reserved", tx);
      const vWallet = await userAccount(vendor.id, "wallet", tx);

      const j1 = await postJournal(
        "topup",
        "tx_topup_1",
        [
          { accountId: clearing, amountKobo: -300_000 },
          { accountId: sWallet, amountKobo: 300_000 },
        ],
        { tx },
      );
      const j2 = await postJournal(
        "allowance_issue",
        "tx_allow_1",
        [
          { accountId: sWallet, amountKobo: -200_000 },
          { accountId: sReserved, amountKobo: 200_000 },
        ],
        { tx },
      );
      const j3 = await postJournal(
        "settlement",
        "tx_allow_1:1",
        [
          { accountId: sReserved, amountKobo: -80_000 },
          { accountId: vWallet, amountKobo: 79_600 },
          { accountId: fees, amountKobo: 400 },
        ],
        { tx, meta: { vendorBusinessName: "Mama Tolu", payerName: "Tolu Adebayo" } },
      );
      const j4 = await postJournal(
        "allowance_release",
        "tx_allow_1",
        [
          { accountId: sReserved, amountKobo: -120_000 },
          { accountId: sWallet, amountKobo: 120_000 },
        ],
        { tx },
      );

      // Give distinct timestamps so ordering and `before` paging are deterministic.
      await tx
        .update(journals)
        .set({ createdAt: new Date("2026-12-14T08:00:00.000Z") })
        .where(eq(journals.id, j1.journalId));
      await tx
        .update(journals)
        .set({ createdAt: new Date("2026-12-14T08:30:00.000Z") })
        .where(eq(journals.id, j2.journalId));
      await tx
        .update(journals)
        .set({ createdAt: new Date("2026-12-14T09:12:00.000Z") })
        .where(eq(journals.id, j3.journalId));
      await tx
        .update(journals)
        .set({ createdAt: new Date("2026-12-14T10:00:00.000Z") })
        .where(eq(journals.id, j4.journalId));

      const all = await listTransactions(student.id, { limit: 10 }, tx);
      expect(
        all.map((i) => ({
          kind: i.kind,
          direction: i.direction,
          amountKobo: i.amountKobo,
          label: i.label,
        })),
      ).toEqual([
        {
          kind: "allowance_release",
          direction: "in",
          amountKobo: 120_000,
          label: "Offline money returned",
        },
        { kind: "settlement", direction: "out", amountKobo: 80_000, label: "Mama Tolu" },
        {
          kind: "allowance_issue",
          direction: "out",
          amountKobo: 200_000,
          label: "Offline money loaded",
        },
        { kind: "topup", direction: "in", amountKobo: 300_000, label: "Top-up" },
      ]);

      // Vendor sees incoming settlement labelled with payer name.
      const vendorItems = await listTransactions(vendor.id, { limit: 10 }, tx);
      expect(vendorItems).toHaveLength(1);
      expect(vendorItems[0]).toMatchObject({
        kind: "settlement",
        direction: "in",
        amountKobo: 79_600,
        label: "Tolu Adebayo",
        status: "settled",
      });

      // HTTP endpoint paging with `limit=2` and `before=<nextBefore>`.
      const app = buildApp();
      const headers = await authHeader(student);

      const page1Res = await app.request("/v1/transactions?limit=2", { headers });
      expect(page1Res.status).toBe(200);
      const page1 = TransactionsResponse.parse(await page1Res.json());
      expect(page1.items.map((i) => i.kind)).toEqual(["allowance_release", "settlement"]);
      expect(page1.nextBefore).toBe("2026-12-14T09:12:00.000Z");

      const page2Res = await app.request(
        `/v1/transactions?limit=2&before=${encodeURIComponent(page1.nextBefore!)}`,
        { headers },
      );
      expect(page2Res.status).toBe(200);
      const page2 = TransactionsResponse.parse(await page2Res.json());
      expect(page2.items.map((i) => i.kind)).toEqual(["allowance_issue", "topup"]);
      expect(page2.nextBefore).toBeNull();
    });
  });

  it("a settled payment shows the vendor Kobo's fee, and the payer the full amount", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, {
        role: "vendor",
        phone: uniquePhone(),
        businessName: "Mama Tolu's Buttery",
      });
      const a = await issueTestAllowance(tx);
      const paid = payOffline(a.state, a.device.privateKey, vendor, 180_000);
      await settleTokens([paid.token], { userId: vendor.id });

      const [mine] = await listTransactions(vendor.id, { limit: 1 });
      expect(mine).toMatchObject({
        kind: "settlement",
        direction: "in",
        amountKobo: 179_100,
        feeKobo: 900,
      });
      const [theirs] = await listTransactions(a.payer.id, { limit: 1 });
      expect(theirs).toMatchObject({
        kind: "settlement",
        direction: "out",
        amountKobo: 180_000,
        label: "Mama Tolu's Buttery",
      });
      expect(theirs!.feeKobo).toBeUndefined();
    });
  });

  it("GET /v1/me returns real wallet and offlineReserved balances from the ledger", async () => {
    await withTestTx(async (tx) => {
      const student = await createUser(tx, { phone: uniquePhone() });
      await fundWallet(tx, student.id, 300_000);
      const wallet = await userAccount(student.id, "wallet", tx);
      const reserved = await userAccount(student.id, "offline_reserved", tx);
      await postJournal(
        "allowance_issue",
        "me_balance_test_1",
        [
          { accountId: wallet, amountKobo: -125_000 },
          { accountId: reserved, amountKobo: 125_000 },
        ],
        { tx },
      );

      const app = buildApp();
      const res = await app.request("/v1/me", { headers: await authHeader(student) });
      expect(res.status).toBe(200);
      const me = MeResponse.parse(await res.json());
      expect(me.balances).toEqual({
        walletKobo: 175_000,
        offlineReservedKobo: 125_000,
      });
    });
  });
});
