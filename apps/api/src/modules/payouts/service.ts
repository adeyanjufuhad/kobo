// Vendor payouts and bank details (docs/PAYMENTS.md §6, TASK-05).
// Only this module touches `payouts`. Novac calls always run outside DB transactions.
import type { Bank, Payout, VendorBankResponse } from "@kobo/shared/api";
import { formatKobo } from "@kobo/shared/money";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { getDb, type DbOrTx } from "../../db/client";
import { ApiError } from "../../lib/errors";
import { getBankDetails, getUser, setBankDetails } from "../auth";
import { sendTelegram } from "../bot";
import { getAccountBalance, postJournal, systemAccount, userAccount } from "../ledger";
import {
  getTransfer,
  initiateTransfer,
  listPayoutBanks,
  NovacError,
  payoutsPaused,
  resolveAccountName,
} from "../payments";
import { payouts, type PayoutRow } from "./schema";

export const MIN_PAYOUT_KOBO = 50_000; // ₦500 (API.md §2, PAYMENTS.md §6)
const BANK_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (API.md)
const POLL_MIN_AGE_MS = 2 * 60 * 1000; // 2 minutes (TASK-05 §4.7)
const STUCK_PENDING_MS = 24 * 60 * 60 * 1000; // 24 hours (PAYMENTS.md §6.5)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toPublicPayout(row: PayoutRow): Payout {
  return {
    id: row.id,
    status: row.status,
    amountKobo: row.amountKobo,
    bankName: row.bankName,
    accountNumberLast4: row.accountNumber.slice(-4),
    createdAt: row.createdAt.toISOString(),
  };
}

// Banks list (24h in-memory cache) -----------------------------------------------------------

let bankCache: { banks: Bank[]; expiresAt: number } | null = null;

export function clearBankCache(): void {
  bankCache = null;
}

export async function listBanks(now: Date = new Date()): Promise<Bank[]> {
  if (bankCache && bankCache.expiresAt > now.getTime()) {
    return bankCache.banks;
  }
  try {
    const banks = await listPayoutBanks();
    bankCache = { banks, expiresAt: now.getTime() + BANK_CACHE_TTL_MS };
    return banks;
  } catch (err) {
    if (err instanceof NovacError) {
      console.error(`[payouts] listPayoutBanks failed (${err.code}): ${err.message}`);
      throw new ApiError("novac_unavailable", 503);
    }
    throw err;
  }
}

// Vendor bank details ------------------------------------------------------------------------

export async function setVendorBank(
  userId: string,
  input: { bankCode: string; accountNumber: string },
): Promise<VendorBankResponse> {
  const user = await getUser(userId);
  if (!user) throw new ApiError("unauthenticated", 401);
  if (user.role !== "vendor") throw new ApiError("forbidden", 403);
  if (user.frozen) throw new ApiError("account_frozen", 403);

  const accountNumber = input.accountNumber.trim();
  if (!/^\d{10}$/.test(accountNumber)) {
    throw new ApiError(
      "invalid_input",
      400,
      "Check accountNumber: must be a 10-digit account number.",
    );
  }

  const bankCode = input.bankCode.trim();
  const banks = await listBanks();
  const bank = banks.find((b) => b.code === bankCode);
  if (!bank) {
    throw new ApiError("invalid_input", 400, "Check bankCode: pick a bank from the list.");
  }

  let accountName: string | null;
  try {
    accountName = await resolveAccountName(bank.code, accountNumber);
  } catch (err) {
    if (err instanceof NovacError) {
      // API.md: accountName is null if Novac can't resolve it.
      console.warn(`[payouts] resolveAccountName failed (${err.code}) for user ${userId}`);
      accountName = null;
    } else {
      throw err;
    }
  }

  await setBankDetails(userId, {
    bankCode: bank.code,
    bankName: bank.name,
    accountNumber,
    accountName,
  });

  return {
    bankCode: bank.code,
    bankName: bank.name,
    accountNumberLast4: accountNumber.slice(-4),
    accountName,
  };
}

// Request payout (PAYMENTS.md §6, TASK-05 §4.4) ----------------------------------------------

async function getPayoutRowById(id: string, tx?: DbOrTx): Promise<PayoutRow | null> {
  const [row] = await getDb(tx).select().from(payouts).where(eq(payouts.id, id)).limit(1);
  return row ?? null;
}

export async function requestPayout(
  userId: string,
  amountKobo: number,
  idempotencyKey: string,
): Promise<Payout> {
  const key = idempotencyKey.trim();
  if (!UUID_RE.test(key)) {
    throw new ApiError("invalid_input", 400, "Check Idempotency-Key: must be a valid UUID.");
  }

  // Idempotency fast-path: same key returns the existing payout without posting again (MONEY-3).
  const [existing] = await getDb()
    .select()
    .from(payouts)
    .where(eq(payouts.idempotencyKey, key))
    .limit(1);
  if (existing) {
    if (existing.userId !== userId) {
      throw new ApiError("forbidden", 403);
    }
    return toPublicPayout(existing);
  }

  // Before any money moves: a transfer Novac is sure to refuse could leave it stuck on the way.
  if (payoutsPaused()) {
    throw new ApiError(
      "unavailable",
      503,
      "Cash-outs aren't open yet. Your money is safe in your Kobo wallet.",
    );
  }

  // Validation checks in order: vendor, not frozen, bank set, ≥ ₦500, ≤ wallet.
  const user = await getUser(userId);
  if (!user) throw new ApiError("unauthenticated", 401);
  if (user.role !== "vendor") throw new ApiError("forbidden", 403);
  if (user.frozen) throw new ApiError("account_frozen", 403);

  const bank = await getBankDetails(userId);
  if (!bank) throw new ApiError("bank_not_set", 409);

  if (!Number.isSafeInteger(amountKobo) || amountKobo < MIN_PAYOUT_KOBO) {
    throw new ApiError("payout_too_small", 400);
  }

  // 1. Insert pending payout + move wallet -> payout_clearing inside one DB transaction.
  const { row, created } = await getDb().transaction(async (tx) => {
    const payoutId = uuidv7();
    const inserted = await tx
      .insert(payouts)
      .values({
        id: payoutId,
        userId,
        idempotencyKey: key,
        amountKobo,
        bankCode: bank.bankCode,
        bankName: bank.bankName,
        accountNumber: bank.accountNumber,
        accountName: bank.accountName,
        status: "pending",
      })
      .onConflictDoNothing({ target: payouts.idempotencyKey })
      .returning();

    if (inserted.length === 0) {
      const [raced] = await tx
        .select()
        .from(payouts)
        .where(eq(payouts.idempotencyKey, key))
        .limit(1);
      if (!raced || raced.userId !== userId) {
        throw new ApiError("forbidden", 403);
      }
      return { row: raced, created: false };
    }

    const walletId = await userAccount(userId, "wallet", tx);
    const clearingId = await systemAccount("payout_clearing", tx);
    await postJournal(
      "payout",
      payoutId,
      [
        { accountId: walletId, amountKobo: -amountKobo },
        { accountId: clearingId, amountKobo },
      ],
      {
        tx,
        meta: {
          label: "Cash-out",
          bankName: bank.bankName,
          accountNumberLast4: bank.accountNumber.slice(-4),
        },
      },
    );

    return { row: inserted[0]!, created: true };
  });

  if (!created) {
    return toPublicPayout(row);
  }

  // 2. Call Novac OUTSIDE the database transaction so a slow partner never holds row locks.
  try {
    const transfer = await initiateTransfer({
      reference: row.id,
      amountKobo,
      bankCode: bank.bankCode,
      accountNumber: bank.accountNumber,
      narration: `Kobo payout for ${user.businessName ?? user.name}`,
    });

    if (transfer.novacRef) {
      await getDb()
        .update(payouts)
        .set({ novacRef: transfer.novacRef, updatedAt: new Date() })
        .where(eq(payouts.id, row.id));
    }

    if (transfer.status === "succeeded" || transfer.status === "failed") {
      await handlePayoutResult(
        row.id,
        transfer.status,
        transfer.status === "failed" ? "Transfer declined by bank." : undefined,
      );
      const updated = await getPayoutRowById(row.id);
      return toPublicPayout(updated ?? row);
    }

    return toPublicPayout(row);
  } catch (err) {
    if (!(err instanceof NovacError)) throw err;
    console.error(`[payouts] initiateTransfer failed (${err.code}) for ${row.id}`);
    // Only a clear refusal, or Novac confirming it never saw the transfer, returns the money.
    // A 5xx, dropped connection or timeout may come after Novac accepted it: refunding then
    // could pay the vendor twice, so it stays pending for the webhook or the poll (MONEY-3).
    // After a timeout Novac may still be working on it, so even "not found" can't be trusted.
    const timedOut = /timed out/i.test(err.message);
    if (err.code === "rejected" || (!timedOut && (await novacNeverSaw(row.id)))) {
      await handlePayoutResult(row.id, "failed", `novac_${err.code}`);
      throw new ApiError("novac_unavailable", 503);
    }
    return toPublicPayout((await getPayoutRowById(row.id)) ?? row);
  }
}

/**
 * After an unclear initiate failure: true only if Novac says it has no such transfer. If it has
 * one, its final status is applied now; if Novac can't be asked, the payout stays pending.
 */
async function novacNeverSaw(reference: string): Promise<boolean> {
  try {
    const transfer = await getTransfer(reference);
    if (transfer.status !== "pending") await handlePayoutResult(reference, transfer.status);
    return false;
  } catch (lookup) {
    if (lookup instanceof NovacError && lookup.code === "not_found") return true;
    console.warn(`[payouts] couldn't ask Novac about ${reference}; keeping pending`);
    return false;
  }
}

// Result handling (webhook, immediate response, or poll cron) --------------------------------

export async function handlePayoutResult(
  reference: string,
  status: "succeeded" | "failed",
  reason?: string,
): Promise<void> {
  if (!UUID_RE.test(reference)) {
    console.warn(`[payouts] ignoring result for non-uuid reference ${reference.slice(0, 24)}`);
    return;
  }

  const finalized = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(payouts)
      .where(eq(payouts.id, reference))
      .for("update")
      .limit(1);

    if (!row) {
      console.warn(`[payouts] result for unknown payout ${reference}`);
      return null;
    }

    // Idempotent: once finalized, repeated webhooks or polls change nothing (PAYMENTS.md §9.10).
    if (row.status !== "pending") {
      return null;
    }

    const clearingId = await systemAccount("payout_clearing", tx);
    if (status === "succeeded") {
      const novacClearingId = await systemAccount("novac_clearing", tx);
      await postJournal(
        "payout_succeeded",
        row.id,
        [
          { accountId: clearingId, amountKobo: -row.amountKobo },
          { accountId: novacClearingId, amountKobo: row.amountKobo },
        ],
        { tx },
      );
      await tx
        .update(payouts)
        .set({ status: "succeeded", updatedAt: new Date() })
        .where(eq(payouts.id, row.id));
    } else {
      const walletId = await userAccount(row.userId, "wallet", tx);
      await postJournal(
        "payout_failed",
        row.id,
        [
          { accountId: clearingId, amountKobo: -row.amountKobo },
          { accountId: walletId, amountKobo: row.amountKobo },
        ],
        {
          tx,
          meta: {
            label: "Cash-out returned",
            bankName: row.bankName,
            accountNumberLast4: row.accountNumber.slice(-4),
          },
        },
      );
      await tx
        .update(payouts)
        .set({
          status: "failed",
          failureReason: reason ?? "Transfer failed",
          updatedAt: new Date(),
        })
        .where(eq(payouts.id, row.id));
    }

    return row;
  });

  if (!finalized) return;

  // Notify vendor on Telegram if linked (best effort; sendTelegram never throws).
  const message =
    status === "succeeded"
      ? `${formatKobo(finalized.amountKobo)} is on its way to your ${finalized.bankName} ••${finalized.accountNumber.slice(-4)}.`
      : "Your cash-out didn't go through. The money is back in your Kobo wallet.";
  await sendTelegram(finalized.userId, message);
}

// Queries ------------------------------------------------------------------------------------

export async function getPayout(userId: string): Promise<Payout[]>;
export async function getPayout(userId: string, id: string): Promise<Payout | null>;
export async function getPayout(userId: string, id?: string): Promise<Payout | Payout[] | null>;
export async function getPayout(userId: string, id?: string): Promise<Payout | Payout[] | null> {
  if (id !== undefined) {
    if (!UUID_RE.test(id)) return null;
    const [row] = await getDb()
      .select()
      .from(payouts)
      .where(and(eq(payouts.id, id), eq(payouts.userId, userId)))
      .limit(1);
    return row ? toPublicPayout(row) : null;
  }

  const rows = await getDb()
    .select()
    .from(payouts)
    .where(eq(payouts.userId, userId))
    .orderBy(desc(payouts.createdAt), desc(payouts.id))
    .limit(10);
  return rows.map(toPublicPayout);
}

export async function listPendingPayouts(userId: string): Promise<{ amountKobo: number }[]> {
  return getDb()
    .select({ amountKobo: payouts.amountKobo })
    .from(payouts)
    .where(and(eq(payouts.userId, userId), eq(payouts.status, "pending")));
}

// Polling cron & ledger check ----------------------------------------------------------------

export async function pollPendingPayouts(
  now: Date = new Date(),
): Promise<{ checked: number; changed: number }> {
  const cutoff = new Date(now.getTime() - POLL_MIN_AGE_MS);
  const pending = await getDb()
    .select({ id: payouts.id })
    .from(payouts)
    .where(and(eq(payouts.status, "pending"), lte(payouts.createdAt, cutoff)));

  let checked = 0;
  let changed = 0;

  for (const row of pending) {
    checked += 1;
    try {
      const transfer = await getTransfer(row.id);
      if (transfer.status === "succeeded" || transfer.status === "failed") {
        await handlePayoutResult(
          row.id,
          transfer.status,
          transfer.status === "failed" ? "Transfer failed on poll." : undefined,
        );
        changed += 1;
      }
    } catch (err) {
      if (err instanceof NovacError) {
        console.warn(`[payouts] poll getTransfer failed (${err.code}) for ${row.id}`);
        continue;
      }
      throw err;
    }
  }

  return { checked, changed };
}

/**
 * PAYMENTS.md §2.5 #5 and §6.5:
 * - `payout_clearing` balance must equal the sum of `pending` payouts.
 * - Any payout stuck `pending` for over 24 hours is flagged.
 */
export async function payoutCheck(tx?: DbOrTx, now: Date = new Date()): Promise<string[]> {
  const db = getDb(tx);
  const problems: string[] = [];

  const [sumRow] = await db
    .select({ total: sql<string>`coalesce(sum(${payouts.amountKobo}), 0)::text` })
    .from(payouts)
    .where(eq(payouts.status, "pending"));
  const pendingTotal = Number(sumRow?.total ?? 0);

  const clearingId = await systemAccount("payout_clearing", db);
  const clearingBalance = await getAccountBalance(clearingId, db);
  if (clearingBalance !== pendingTotal) {
    problems.push(
      `payout_clearing balance is ${clearingBalance}, but pending payouts sum to ${pendingTotal}.`,
    );
  }

  const stuckBefore = new Date(now.getTime() - STUCK_PENDING_MS);
  const stuck = await db
    .select({ id: payouts.id })
    .from(payouts)
    .where(and(eq(payouts.status, "pending"), lte(payouts.createdAt, stuckBefore)));

  for (const row of stuck) {
    problems.push(`Payout ${row.id} has been pending for more than 24 hours.`);
  }

  return problems;
}
