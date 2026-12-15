import { eq, inArray } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { closeTestDb, withCommittedTestDb } from "../../../test/db";
import { uniquePhone } from "../../../test/fixtures";
import { users } from "../auth/schema";
import { accounts, journals, postings } from "./schema";
import {
  getAccountBalance,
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

describe("ledger/concurrency (PAYMENTS.md §9 #3)", () => {
  it("allows exactly 10 of 20 parallel ₦100 debits on a ₦1,000 wallet and never goes negative", async () => {
    const userId = uuidv7();
    const runTag = uuidv7();
    const createdJournalIds: string[] = [];

    await withCommittedTestDb(async (db) => {
      try {
        await db.insert(users).values({
          id: userId,
          name: "Concurrency Tester",
          phone: uniquePhone(),
          pinHash: "not-used-in-ledger-test",
          role: "student",
        });

        const clearing = await systemAccount("novac_clearing");
        const payoutClearing = await systemAccount("payout_clearing");
        const wallet = await userAccount(userId, "wallet");

        // Fund ₦1,000 (100_000 kobo).
        const topup = await postJournal("topup", `conc_topup_${runTag}`, [
          { accountId: clearing, amountKobo: -100_000 },
          { accountId: wallet, amountKobo: 100_000 },
        ]);
        createdJournalIds.push(topup.journalId);

        // Fire 20 parallel ₦100 (10_000 kobo) debits across real concurrent Postgres transactions.
        const attempts = Array.from({ length: 20 }, (_, i) =>
          postJournal("payout", `conc_debit_${runTag}_${i}`, [
            { accountId: wallet, amountKobo: -10_000 },
            { accountId: payoutClearing, amountKobo: 10_000 },
          ]),
        );

        const settled = await Promise.allSettled(attempts);
        const succeeded = settled.filter(
          (r): r is PromiseFulfilledResult<{ journalId: string; created: boolean }> =>
            r.status === "fulfilled",
        );
        const failed = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        for (const s of succeeded) {
          createdJournalIds.push(s.value.journalId);
        }

        expect(succeeded).toHaveLength(10);
        expect(failed).toHaveLength(10);
        for (const f of failed) {
          expect(f.reason).toBeInstanceOf(LedgerError);
          expect((f.reason as LedgerError).code).toBe("insufficient_funds");
        }

        expect(await getAccountBalance(wallet)).toBe(0);
      } finally {
        // Clean up committed rows in FK-safe order so the test database stays spotless.
        if (createdJournalIds.length > 0) {
          await db.delete(postings).where(inArray(postings.journalId, createdJournalIds));
          await db.delete(journals).where(inArray(journals.id, createdJournalIds));
        }
        await db.delete(accounts).where(eq(accounts.ownerId, userId));
        await db.delete(users).where(eq(users.id, userId));
      }
    });
  }, 60_000);
});
