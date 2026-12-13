import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { closeTestDb, withCommittedTestDb, withTestTx } from "../../../test/db";
import { createUser, uniquePhone } from "../../../test/fixtures";
import { journals } from "./schema";
import {
  getAccountBalance,
  getBalances,
  ledgerCheck,
  LedgerError,
  postJournal,
  systemAccount,
  userAccount,
} from "./service";

afterEach(async () => {
  const report = await withCommittedTestDb((db) => ledgerCheck(db));
  expect(report.ok).toBe(true);
});

afterAll(async () => {
  await closeTestDb();
});

describe("ledger/postJournal", () => {
  it("refuses postings that do not sum to zero (PAYMENTS.md §9 #1)", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      const clearing = await systemAccount("novac_clearing", tx);
      const wallet = await userAccount(user.id, "wallet", tx);

      await expect(
        postJournal(
          "topup",
          "unbalanced_1",
          [
            { accountId: clearing, amountKobo: -10_000 },
            { accountId: wallet, amountKobo: 9_000 },
          ],
          { tx },
        ),
      ).rejects.toMatchObject({ name: "LedgerError", code: "unbalanced" });

      await expect(
        postJournal("topup", "single_posting", [{ accountId: wallet, amountKobo: 10_000 }], { tx }),
      ).rejects.toMatchObject({ name: "LedgerError", code: "unbalanced" });
    });
  });

  it("refuses zero, float, or unsafe-integer amounts (MONEY-1)", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      const clearing = await systemAccount("novac_clearing", tx);
      const wallet = await userAccount(user.id, "wallet", tx);

      for (const bad of [
        0,
        12.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.MAX_SAFE_INTEGER + 1,
      ]) {
        await expect(
          postJournal(
            "topup",
            `bad_${String(bad)}`,
            [
              { accountId: clearing, amountKobo: -bad },
              { accountId: wallet, amountKobo: bad },
            ],
            { tx },
          ),
        ).rejects.toMatchObject({ name: "LedgerError", code: "bad_amount" });
      }
    });
  });

  it("is idempotent on (kind, ref): posting twice changes balances once and returns created=false (#2)", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      const clearing = await systemAccount("novac_clearing", tx);
      const wallet = await userAccount(user.id, "wallet", tx);

      const first = await postJournal(
        "topup",
        "novac_ref_dup_1",
        [
          { accountId: clearing, amountKobo: -50_000 },
          { accountId: wallet, amountKobo: 50_000 },
        ],
        { tx },
      );
      expect(first.created).toBe(true);

      const second = await postJournal(
        "topup",
        "novac_ref_dup_1",
        [
          { accountId: clearing, amountKobo: -50_000 },
          { accountId: wallet, amountKobo: 50_000 },
        ],
        { tx },
      );
      expect(second.created).toBe(false);
      expect(second.journalId).toBe(first.journalId);

      const balances = await getBalances(user.id, tx);
      expect(balances.walletKobo).toBe(50_000);
    });
  });

  it("refuses to take a user wallet below zero", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      const clearing = await systemAccount("novac_clearing", tx);
      const payoutClearing = await systemAccount("payout_clearing", tx);
      const wallet = await userAccount(user.id, "wallet", tx);

      await postJournal(
        "topup",
        "seed_neg_check",
        [
          { accountId: clearing, amountKobo: -10_000 },
          { accountId: wallet, amountKobo: 10_000 },
        ],
        { tx },
      );

      // Post without opts.tx so postJournal runs inside a savepoint inside withTestTx.
      await expect(
        postJournal("payout", "too_big_payout", [
          { accountId: wallet, amountKobo: -15_000 },
          { accountId: payoutClearing, amountKobo: 15_000 },
        ]),
      ).rejects.toBeInstanceOf(LedgerError);

      await expect(
        postJournal("payout", "too_big_payout_2", [
          { accountId: wallet, amountKobo: -15_000 },
          { accountId: payoutClearing, amountKobo: 15_000 },
        ]),
      ).rejects.toMatchObject({ code: "insufficient_funds" });

      expect(await getAccountBalance(wallet, tx)).toBe(10_000);
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });

  it("allows a listed account to go negative via allowNegative (used during fraud_cover)", async () => {
    await withTestTx(async (tx) => {
      const payer = await createUser(tx, { phone: uniquePhone() });
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const reserved = await userAccount(payer.id, "offline_reserved", tx);
      const vendorWallet = await userAccount(vendor.id, "wallet", tx);
      const fraudLoss = await systemAccount("fraud_loss", tx);

      // Step 1: double-spend settlement pushes payer.offline_reserved negative inside tx.
      await postJournal(
        "settlement_conflict",
        "allow_neg_conflict_1",
        [
          { accountId: reserved, amountKobo: -50_000 },
          { accountId: vendorWallet, amountKobo: 50_000 },
        ],
        { allowNegative: [reserved], tx },
      );
      expect(await getAccountBalance(reserved, tx)).toBe(-50_000);

      // Step 2: fraud_cover brings offline_reserved back to 0 in the same tx.
      await postJournal(
        "fraud_cover",
        "allow_neg_conflict_1",
        [
          { accountId: fraudLoss, amountKobo: -50_000 },
          { accountId: reserved, amountKobo: 50_000 },
        ],
        { tx },
      );
      expect(await getAccountBalance(reserved, tx)).toBe(0);
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });

  it("rolls back the journal when the caller's transaction rolls back", async () => {
    const ref = `rollback_test_${Date.now()}`;
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      const clearing = await systemAccount("novac_clearing", tx);
      const wallet = await userAccount(user.id, "wallet", tx);

      const { created } = await postJournal(
        "topup",
        ref,
        [
          { accountId: clearing, amountKobo: -25_000 },
          { accountId: wallet, amountKobo: 25_000 },
        ],
        { tx },
      );
      expect(created).toBe(true);
    });

    // After withTestTx rolls back, the journal must not exist in the DB.
    const found = await withCommittedTestDb((db) =>
      db.select().from(journals).where(eq(journals.ref, ref)),
    );
    expect(found).toHaveLength(0);
  });
});
