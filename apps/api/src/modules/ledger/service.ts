// TEMPORARY (until David's TASK-02 lands): the ledger contract from TASK-02 §3, implemented to
// PAYMENTS.md §2.4, so allowances and settlement can run. Only what they need: no
// listTransactions yet. David's TASK-02 replaces this module whole.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { getDb, type DbOrTx, type Tx } from "../../db/client";
import { accounts, journals, postings } from "./schema";

export type AccountKind =
  "wallet" | "offline_reserved" | "novac_clearing" | "payout_clearing" | "kobo_fees" | "fraud_loss";
export type JournalKind =
  | "topup"
  | "allowance_issue"
  | "settlement"
  | "settlement_conflict"
  | "fraud_cover"
  | "allowance_release"
  | "payout"
  | "payout_succeeded"
  | "payout_failed";
export type SystemAccountKind = "novac_clearing" | "payout_clearing" | "kobo_fees" | "fraud_loss";

export interface Posting {
  accountId: string;
  amountKobo: number;
}

export class LedgerError extends Error {
  constructor(public code: "unbalanced" | "bad_amount" | "insufficient_funds") {
    super(`ledger: ${code}`);
    this.name = "LedgerError";
  }
}

const USER_KINDS = new Set<AccountKind>(["wallet", "offline_reserved"]);

/** The user's wallet or offline_reserved account id; created on first use. */
export async function userAccount(
  userId: string,
  kind: "wallet" | "offline_reserved",
  tx?: Tx,
): Promise<string> {
  const db = getDb(tx);
  const find = () =>
    db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.ownerId, userId), eq(accounts.kind, kind)))
      .limit(1);
  const [found] = await find();
  if (found) return found.id;
  await db.insert(accounts).values({ id: uuidv7(), ownerId: userId, kind }).onConflictDoNothing();
  const [created] = await find();
  return created!.id;
}

const systemIds = new Map<SystemAccountKind, string>();

/** A system account id (one per kind); created if missing, then cached. */
export async function systemAccount(kind: SystemAccountKind, tx?: Tx): Promise<string> {
  const cached = systemIds.get(kind);
  if (cached) return cached;
  const db = getDb(tx);
  const find = () =>
    db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(isNull(accounts.ownerId), eq(accounts.kind, kind)))
      .limit(1);
  let [row] = await find();
  if (!row) {
    await db.insert(accounts).values({ id: uuidv7(), ownerId: null, kind }).onConflictDoNothing();
    [row] = await find();
  }
  systemIds.set(kind, row!.id);
  return row!.id;
}

/** Creates the four system accounts if missing (startup, seed and test setup). */
export async function ensureSystemAccounts(db: DbOrTx = getDb()): Promise<void> {
  for (const kind of ["novac_clearing", "payout_clearing", "kobo_fees", "fraud_loss"] as const) {
    await db.insert(accounts).values({ id: uuidv7(), ownerId: null, kind }).onConflictDoNothing();
  }
}

async function balanceOf(db: DbOrTx, accountId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${postings.amountKobo}), 0)` })
    .from(postings)
    .where(eq(postings.accountId, accountId));
  return Number(row?.total ?? 0);
}

/**
 * PAYMENTS.md §2.4: the only way money moves. Idempotent on (kind, ref): a repeat posts nothing
 * and returns created: false. User accounts are locked in id order and may not go below zero
 * unless listed in allowNegative.
 */
export async function postJournal(
  kind: JournalKind,
  ref: string,
  lines: Posting[],
  opts: { allowNegative?: string[]; tx?: Tx; meta?: Record<string, unknown> } = {},
): Promise<{ journalId: string; created: boolean }> {
  if (lines.some((p) => !Number.isSafeInteger(p.amountKobo) || p.amountKobo === 0)) {
    throw new LedgerError("bad_amount");
  }
  if (lines.length < 2 || lines.reduce((n, p) => n + p.amountKobo, 0) !== 0) {
    throw new LedgerError("unbalanced");
  }

  const run = async (db: DbOrTx) => {
    const [journal] = await db
      .insert(journals)
      .values({ id: uuidv7(), kind, ref, meta: opts.meta ?? {} })
      .onConflictDoNothing({ target: [journals.kind, journals.ref] })
      .returning({ id: journals.id });
    if (!journal) {
      const [existing] = await db
        .select({ id: journals.id })
        .from(journals)
        .where(and(eq(journals.kind, kind), eq(journals.ref, ref)))
        .limit(1);
      return { journalId: existing!.id, created: false };
    }

    const ids = [...new Set(lines.map((p) => p.accountId))].sort();
    const rows = await db
      .select({ id: accounts.id, kind: accounts.kind })
      .from(accounts)
      .where(inArray(accounts.id, ids))
      .orderBy(accounts.id)
      .for("update");
    const allowNegative = new Set(opts.allowNegative ?? []);
    for (const account of rows) {
      if (!USER_KINDS.has(account.kind) || allowNegative.has(account.id)) continue;
      const delta = lines
        .filter((p) => p.accountId === account.id)
        .reduce((n, p) => n + p.amountKobo, 0);
      if (delta < 0 && (await balanceOf(db, account.id)) + delta < 0) {
        throw new LedgerError("insufficient_funds");
      }
    }

    await db.insert(postings).values(
      lines.map((p) => ({
        journalId: journal.id,
        accountId: p.accountId,
        amountKobo: p.amountKobo,
      })),
    );
    return { journalId: journal.id, created: true };
  };

  if (opts.tx) return run(opts.tx);
  return getDb().transaction((tx) => run(tx));
}

export async function getAccountBalance(accountId: string, tx?: Tx): Promise<number> {
  return balanceOf(getDb(tx), accountId);
}

export async function getBalances(
  userId: string,
  tx?: Tx,
): Promise<{ walletKobo: number; offlineReservedKobo: number }> {
  const [wallet, reserved] = await Promise.all([
    userAccount(userId, "wallet", tx),
    userAccount(userId, "offline_reserved", tx),
  ]);
  return {
    walletKobo: await getAccountBalance(wallet, tx),
    offlineReservedKobo: await getAccountBalance(reserved, tx),
  };
}

/** PAYMENTS.md §2.5 invariants 1–3. */
export async function ledgerCheck(tx?: Tx): Promise<{ ok: boolean; problems: string[] }> {
  const db = getDb(tx);
  const problems: string[] = [];
  const [total] = await db
    .select({ total: sql<string>`coalesce(sum(${postings.amountKobo}), 0)` })
    .from(postings);
  if (Number(total?.total ?? 0) !== 0) problems.push(`postings sum to ${total?.total}, not 0`);
  const unbalanced = await db
    .select({ journalId: postings.journalId })
    .from(postings)
    .groupBy(postings.journalId)
    .having(sql`sum(${postings.amountKobo}) <> 0`);
  for (const j of unbalanced) problems.push(`journal ${j.journalId} doesn't sum to 0`);
  const negative = await db
    .select({ id: accounts.id, kind: accounts.kind })
    .from(accounts)
    .innerJoin(postings, eq(postings.accountId, accounts.id))
    .where(inArray(accounts.kind, ["wallet", "offline_reserved"]))
    .groupBy(accounts.id, accounts.kind)
    .having(sql`sum(${postings.amountKobo}) < 0`);
  for (const a of negative) problems.push(`${a.kind} account ${a.id} is negative`);
  return { ok: problems.length === 0, problems };
}
