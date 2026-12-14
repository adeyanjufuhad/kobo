// Double-entry ledger service (docs/PAYMENTS.md §2, MONEY-1 to MONEY-3).
// Only this module touches `accounts`, `journals`, and `postings`.
import type { TransactionItem, TxKind } from "@kobo/shared/api";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { getDb, type DbOrTx, type Tx } from "../../db/client";
import {
  accounts,
  journals,
  postings,
  type AccountKind,
  type JournalKind,
  type SystemAccountKind,
  type UserAccountKind,
} from "./schema";

export type { AccountKind, JournalKind, SystemAccountKind, UserAccountKind };

export interface Posting {
  accountId: string;
  amountKobo: number;
}

export type LedgerErrorCode = "unbalanced" | "bad_amount" | "insufficient_funds";

export class LedgerError extends Error {
  constructor(
    public readonly code: LedgerErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "LedgerError";
  }
}

export const SYSTEM_ACCOUNT_KINDS: readonly SystemAccountKind[] = [
  "novac_clearing",
  "payout_clearing",
  "kobo_fees",
  "fraud_loss",
] as const;

const systemAccountCache = new Map<SystemAccountKind, string>();

export function clearSystemAccountCache(): void {
  systemAccountCache.clear();
}

// Accounts -----------------------------------------------------------------------------------

export async function ensureSystemAccounts(
  tx?: DbOrTx,
): Promise<Record<SystemAccountKind, string>> {
  const db = getDb(tx);
  await db
    .insert(accounts)
    .values(SYSTEM_ACCOUNT_KINDS.map((kind) => ({ id: uuidv7(), ownerId: null, kind })))
    .onConflictDoNothing();

  const rows = await db
    .select({ id: accounts.id, kind: accounts.kind })
    .from(accounts)
    .where(and(isNull(accounts.ownerId), inArray(accounts.kind, [...SYSTEM_ACCOUNT_KINDS])));

  const result = {} as Record<SystemAccountKind, string>;
  for (const row of rows) {
    const kind = row.kind as SystemAccountKind;
    result[kind] = row.id;
    if (!tx) {
      systemAccountCache.set(kind, row.id);
    }
  }

  return result;
}

export async function systemAccount(kind: SystemAccountKind, tx?: DbOrTx): Promise<string> {
  if (!tx) {
    const cached = systemAccountCache.get(kind);
    if (cached) return cached;
  }

  const db = getDb(tx);
  const [existing] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(isNull(accounts.ownerId), eq(accounts.kind, kind)))
    .limit(1);

  if (existing) {
    if (!tx) systemAccountCache.set(kind, existing.id);
    return existing.id;
  }

  await db.insert(accounts).values({ id: uuidv7(), ownerId: null, kind }).onConflictDoNothing();

  const [created] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(isNull(accounts.ownerId), eq(accounts.kind, kind)))
    .limit(1);

  if (!tx) systemAccountCache.set(kind, created!.id);
  return created!.id;
}

export async function userAccount(
  userId: string,
  kind: UserAccountKind,
  tx?: DbOrTx,
): Promise<string> {
  const db = getDb(tx);
  const [existing] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.ownerId, userId), eq(accounts.kind, kind)))
    .limit(1);

  if (existing) return existing.id;

  const id = uuidv7();
  const inserted = await db
    .insert(accounts)
    .values({ id, ownerId: userId, kind })
    .onConflictDoNothing({ target: [accounts.ownerId, accounts.kind] })
    .returning({ id: accounts.id });

  if (inserted[0]) return inserted[0].id;

  const [raced] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.ownerId, userId), eq(accounts.kind, kind)))
    .limit(1);

  return raced!.id;
}

export async function createUserAccounts(
  userId: string,
  tx?: DbOrTx,
): Promise<{ walletId: string; offlineReservedId: string }> {
  const walletId = await userAccount(userId, "wallet", tx);
  const offlineReservedId = await userAccount(userId, "offline_reserved", tx);
  return { walletId, offlineReservedId };
}

// Core posting engine (PAYMENTS.md §2.4) -----------------------------------------------------

export async function postJournal(
  kind: JournalKind,
  ref: string,
  entries: Posting[],
  opts?: { allowNegative?: string[]; tx?: DbOrTx; meta?: Record<string, unknown> },
): Promise<{ journalId: string; created: boolean }> {
  if (entries.length < 2) {
    throw new LedgerError("unbalanced", "A journal must contain at least two postings.");
  }

  let total = 0;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.amountKobo) || entry.amountKobo === 0) {
      throw new LedgerError(
        "bad_amount",
        "Posting amountKobo must be a non-zero safe integer (kobo).",
      );
    }
    total += entry.amountKobo;
  }

  if (total !== 0) {
    throw new LedgerError("unbalanced", `Postings must sum to 0 (got ${total}).`);
  }

  const run = async (db: DbOrTx): Promise<{ journalId: string; created: boolean }> => {
    // 1. Idempotent journal insert on (kind, ref) (MONEY-3).
    const newJournalId = uuidv7();
    const inserted = await db
      .insert(journals)
      .values({
        id: newJournalId,
        kind,
        ref,
        meta: opts?.meta ?? {},
      })
      .onConflictDoNothing({ target: [journals.kind, journals.ref] })
      .returning({ id: journals.id });

    if (inserted.length === 0) {
      const [existing] = await db
        .select({ id: journals.id })
        .from(journals)
        .where(and(eq(journals.kind, kind), eq(journals.ref, ref)))
        .limit(1);
      return { journalId: existing!.id, created: false };
    }

    const journalId = inserted[0]!.id;

    // 2. Lock affected user accounts in ascending id order to avoid deadlocks.
    const uniqueAccountIds = [...new Set(entries.map((e) => e.accountId))].sort();
    const lockedUserAccounts = await db
      .select({ id: accounts.id, kind: accounts.kind })
      .from(accounts)
      .where(and(inArray(accounts.id, uniqueAccountIds), isNotNull(accounts.ownerId)))
      .orderBy(asc(accounts.id))
      .for("update");

    // 3. Enforce non-negative invariant on wallet and offline_reserved accounts.
    const allowNegativeSet = new Set(opts?.allowNegative ?? []);
    const deltaByAccount = new Map<string, number>();
    for (const entry of entries) {
      deltaByAccount.set(
        entry.accountId,
        (deltaByAccount.get(entry.accountId) ?? 0) + entry.amountKobo,
      );
    }

    for (const acc of lockedUserAccounts) {
      if (acc.kind !== "wallet" && acc.kind !== "offline_reserved") continue;
      if (allowNegativeSet.has(acc.id)) continue;

      const delta = deltaByAccount.get(acc.id) ?? 0;
      if (delta >= 0) continue;

      const current = await getAccountBalance(acc.id, db);
      if (current + delta < 0) {
        throw new LedgerError(
          "insufficient_funds",
          "You don't have enough in your wallet for that.",
        );
      }
    }

    // 4. Insert postings.
    await db.insert(postings).values(
      entries.map((entry) => ({
        journalId,
        accountId: entry.accountId,
        amountKobo: entry.amountKobo,
      })),
    );

    return { journalId, created: true };
  };

  if (opts?.tx) {
    return run(opts.tx);
  }
  return getDb().transaction((tx) => run(tx));
}

// Balances -----------------------------------------------------------------------------------

export async function getAccountBalance(accountId: string, tx?: DbOrTx): Promise<number> {
  // Summing postings on read is fine at hackathon scale;
  // a balance snapshot table is the next step once posting volume grows.
  const db = getDb(tx);
  const [row] = await db
    .select({
      balance: sql<string>`coalesce(sum(${postings.amountKobo}), 0)::text`,
    })
    .from(postings)
    .where(eq(postings.accountId, accountId));
  return Number(row?.balance ?? 0);
}

export async function getBalances(
  userId: string,
  tx?: DbOrTx,
): Promise<{ walletKobo: number; offlineReservedKobo: number }> {
  // Summing postings on read is fine at hackathon scale;
  // a balance snapshot table is the next step once posting volume grows.
  const db = getDb(tx);
  const rows = await db
    .select({
      kind: accounts.kind,
      balance: sql<string>`coalesce(sum(${postings.amountKobo}), 0)::text`,
    })
    .from(accounts)
    .leftJoin(postings, eq(postings.accountId, accounts.id))
    .where(
      and(eq(accounts.ownerId, userId), inArray(accounts.kind, ["wallet", "offline_reserved"])),
    )
    .groupBy(accounts.kind);

  let walletKobo = 0;
  let offlineReservedKobo = 0;
  for (const row of rows) {
    if (row.kind === "wallet") walletKobo = Number(row.balance);
    if (row.kind === "offline_reserved") offlineReservedKobo = Number(row.balance);
  }
  return { walletKobo, offlineReservedKobo };
}

// Transactions feed (API.md GET /v1/transactions) --------------------------------------------

function readMetaString(meta: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const v = meta[key];
    if (typeof v === "string" && v.trim().length > 0) return v.trim();
  }
  return null;
}

function mapJournalToTransaction(row: {
  id: string;
  kind: JournalKind;
  meta: Record<string, unknown>;
  createdAt: Date;
  walletDelta: number;
  reservedDelta: number;
  feeKobo: number;
}): TransactionItem | null {
  const { id, kind, meta, createdAt, walletDelta, reservedDelta, feeKobo } = row;
  const at = createdAt.toISOString();
  const status = readMetaString(meta, "status") ?? "settled";

  if (kind === "allowance_issue") {
    const amountKobo = Math.abs(walletDelta || reservedDelta);
    if (amountKobo === 0) return null;
    return {
      id,
      kind: "allowance_issue",
      direction: "out",
      amountKobo,
      label: readMetaString(meta, "label") ?? "Offline money loaded",
      status,
      at,
    };
  }

  if (kind === "allowance_release") {
    const amountKobo = Math.abs(walletDelta || reservedDelta);
    if (amountKobo === 0) return null;
    return {
      id,
      kind: "allowance_release",
      direction: "in",
      amountKobo,
      label: readMetaString(meta, "label") ?? "Offline money returned",
      status,
      at,
    };
  }

  if (kind === "topup") {
    const amountKobo = Math.abs(walletDelta);
    if (amountKobo === 0) return null;
    return {
      id,
      kind: "topup",
      direction: walletDelta >= 0 ? "in" : "out",
      amountKobo,
      label: readMetaString(meta, "label") ?? "Top-up",
      status,
      at,
    };
  }

  if (kind === "payout") {
    const amountKobo = Math.abs(walletDelta);
    if (amountKobo === 0) return null;
    return {
      id,
      kind: "payout",
      direction: "out",
      amountKobo,
      label: readMetaString(meta, "label") ?? "Cash-out",
      status,
      at,
    };
  }

  if (kind === "payout_failed") {
    const amountKobo = Math.abs(walletDelta);
    if (amountKobo === 0) return null;
    return {
      id,
      kind: "payout_failed",
      direction: "in",
      amountKobo,
      label: readMetaString(meta, "label") ?? "Cash-out returned",
      status,
      at,
    };
  }

  if (kind === "settlement" || kind === "settlement_conflict") {
    const net = walletDelta !== 0 ? walletDelta : reservedDelta;
    if (net === 0) return null;
    const direction = net > 0 ? "in" : "out";
    const label =
      direction === "out"
        ? (readMetaString(meta, "vendorBusinessName", "vendorName", "businessName", "label") ??
          "Payment")
        : (readMetaString(meta, "payerName", "label") ?? "Payment received");
    return {
      id,
      kind: "settlement",
      direction,
      amountKobo: Math.abs(net),
      label,
      status,
      at,
      // The fee is the vendor's to see: the payer paid the full amount.
      ...(direction === "in" && feeKobo > 0 ? { feeKobo } : {}),
    };
  }

  if (kind === "fraud_cover") {
    const net = walletDelta !== 0 ? walletDelta : reservedDelta;
    if (net === 0) return null;
    return {
      id,
      kind: "fraud_cover",
      direction: net > 0 ? "in" : "out",
      amountKobo: Math.abs(net),
      label: readMetaString(meta, "label") ?? "Account adjustment",
      status,
      at,
    };
  }

  // payout_succeeded touches system accounts only; guard just in case.
  const fallbackDelta = walletDelta + reservedDelta;
  if (fallbackDelta === 0) return null;
  return {
    id,
    kind: kind as TxKind,
    direction: fallbackDelta > 0 ? "in" : "out",
    amountKobo: Math.abs(fallbackDelta),
    label: readMetaString(meta, "label") ?? "Transaction",
    status,
    at,
  };
}

export async function listTransactions(
  userId: string,
  opts: { limit: number; before?: Date },
  tx?: DbOrTx,
): Promise<TransactionItem[]> {
  const db = getDb(tx);
  const limit = Math.max(1, Math.min(opts.limit, 101));

  const conditions = [
    eq(accounts.ownerId, userId),
    inArray(accounts.kind, ["wallet", "offline_reserved"]),
  ];
  if (opts.before) {
    conditions.push(lt(journals.createdAt, opts.before));
  }

  const rows = await db
    .select({
      id: journals.id,
      kind: journals.kind,
      meta: journals.meta,
      createdAt: journals.createdAt,
      walletDelta: sql<string>`coalesce(sum(case when ${accounts.kind} = 'wallet' then ${postings.amountKobo} else 0 end), 0)::text`,
      reservedDelta: sql<string>`coalesce(sum(case when ${accounts.kind} = 'offline_reserved' then ${postings.amountKobo} else 0 end), 0)::text`,
      // Kobo's fee on this journal (a settlement credits kobo_fees), for the vendor's receipt.
      feeKobo: sql<string>`(select coalesce(sum(fp.amount_kobo), 0) from postings fp join accounts fa on fa.id = fp.account_id where fp.journal_id = ${journals.id} and fa.kind = 'kobo_fees')::text`,
    })
    .from(journals)
    .innerJoin(postings, eq(postings.journalId, journals.id))
    .innerJoin(accounts, eq(accounts.id, postings.accountId))
    .where(and(...conditions))
    .groupBy(journals.id, journals.kind, journals.meta, journals.createdAt)
    .orderBy(desc(journals.createdAt), desc(journals.id))
    .limit(limit);

  const items: TransactionItem[] = [];
  for (const row of rows) {
    const mapped = mapJournalToTransaction({
      id: row.id,
      kind: row.kind,
      meta: row.meta ?? {},
      createdAt: row.createdAt,
      walletDelta: Number(row.walletDelta),
      reservedDelta: Number(row.reservedDelta),
      feeKobo: Number(row.feeKobo),
    });
    if (mapped) items.push(mapped);
  }
  return items;
}

// Ledger integrity check (PAYMENTS.md §2.5) --------------------------------------------------

export async function ledgerCheck(tx?: DbOrTx): Promise<{ ok: boolean; problems: string[] }> {
  const db = getDb(tx);
  const problems: string[] = [];

  // 1. Global sum of all postings must be 0.
  const [globalRow] = await db
    .select({ sum: sql<string>`coalesce(sum(${postings.amountKobo}), 0)::text` })
    .from(postings);
  const globalSum = Number(globalRow?.sum ?? 0);
  if (globalSum !== 0) {
    problems.push(`Global postings sum is ${globalSum}, expected 0.`);
  }

  // 2. Every journal's postings must sum to 0.
  const unbalancedJournals = await db
    .select({
      journalId: postings.journalId,
      sum: sql<string>`sum(${postings.amountKobo})::text`,
    })
    .from(postings)
    .groupBy(postings.journalId)
    .having(sql`sum(${postings.amountKobo}) <> 0`);

  for (const row of unbalancedJournals) {
    problems.push(`Journal ${row.journalId} postings sum to ${row.sum}, expected 0.`);
  }

  // 3. No wallet or offline_reserved account may have a negative balance.
  const negativeAccounts = await db
    .select({
      accountId: accounts.id,
      kind: accounts.kind,
      balance: sql<string>`coalesce(sum(${postings.amountKobo}), 0)::text`,
    })
    .from(accounts)
    .leftJoin(postings, eq(postings.accountId, accounts.id))
    .where(inArray(accounts.kind, ["wallet", "offline_reserved"]))
    .groupBy(accounts.id, accounts.kind)
    .having(sql`coalesce(sum(${postings.amountKobo}), 0) < 0`);

  for (const row of negativeAccounts) {
    problems.push(`Account ${row.accountId} (${row.kind}) has negative balance ${row.balance}.`);
  }

  // 4. Allowances invariant via allowances module index.ts (dynamic import avoids load-time cycle).
  const { allowanceCheck } = await import("../allowances");
  problems.push(...(await allowanceCheck(tx as Tx | undefined)));

  // 5. Payouts invariant: payout_clearing matches pending payouts and none stuck > 24h.
  const { payoutCheck } = await import("../payouts");
  problems.push(...(await payoutCheck(tx)));

  return { ok: problems.length === 0, problems };
}
