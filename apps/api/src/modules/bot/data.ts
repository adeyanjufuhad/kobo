// Reads the bot needs from modules whose contract doesn't offer them yet. Each adapter says
// which task replaces it; nothing outside the bot module imports this file.
import type { ErrorCode } from "@kobo/shared/errors";
import { ApiError } from "../../lib/errors";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { users } from "../../db/schema";
import { lagosToday } from "../settlement";
import { paymentTokens } from "../settlement/schema";

// TODO(D-01): ask David for `auth.getTelegramChat(userId)` so this read moves into auth.
export async function getTelegramChatId(userId: string): Promise<number | null> {
  const [row] = await getDb()
    .select({ chatId: users.telegramChatId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.chatId ?? null;
}

// TODO(D-01): the same, for the vendor's last known count of payments waiting on their phone.
export async function getPendingSyncCount(userId: string): Promise<number | null> {
  const [row] = await getDb()
    .select({ pending: users.lastSyncPendingCount })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.pending ?? null;
}

export interface PayoutView {
  id: string;
  status: "pending" | "succeeded" | "failed";
  amountKobo: number;
  bankName: string;
  accountNumberLast4: string;
}

export type PayoutResult =
  { ok: true; payout: PayoutView } | { ok: false; code: ErrorCode; message?: string };

/**
 * The Confirm button's cash-out, through `payouts.requestPayout` (the only way money leaves).
 * The draft id is the idempotency key, so a double tap pays once (TASK-05 §3).
 */
export async function requestPayout(
  userId: string,
  amountKobo: number,
  idempotencyKey: string,
): Promise<PayoutResult> {
  // Imported when used: payouts imports the bot (sendTelegram), so a top-level import would loop.
  const payouts = await import("../payouts");
  try {
    const payout = await payouts.requestPayout(userId, amountKobo, idempotencyKey);
    return {
      ok: true,
      payout: {
        id: payout.id,
        status: payout.status,
        amountKobo: payout.amountKobo,
        bankName: payout.bankName,
        accountNumberLast4: payout.accountNumberLast4,
      },
    };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, code: err.code, message: err.message };
    if (err instanceof Error && err.name === "LedgerError") {
      return { ok: false, code: "insufficient_funds" };
    }
    throw err;
  }
}

/** Pending cash-outs, so the bot's balance can say what's on its way. */
export async function listPendingPayouts(userId: string): Promise<{ amountKobo: number }[]> {
  return (await import("../payouts")).listPendingPayouts(userId);
}

/**
 * A student's offline payments today (Lagos day), by when they paid: the same count the
 * assistant's get_sales_summary gives, so /today and a question agree.
 */
export async function getStudentToday(
  userId: string,
  now: Date = new Date(),
): Promise<{ count: number; totalKobo: number } | null> {
  const from = new Date(`${lagosToday(now)}T00:00:00+01:00`);
  const [row] = await getDb()
    .select({
      count: sql<number>`count(*)::int`,
      total: sql<number>`coalesce(sum(${paymentTokens.amountKobo}), 0)::bigint`,
    })
    .from(paymentTokens)
    .where(
      and(
        eq(paymentTokens.payerId, userId),
        gte(paymentTokens.createdAtDevice, from),
        lt(paymentTokens.createdAtDevice, new Date(from.getTime() + 86_400_000)),
      ),
    );
  return { count: Number(row?.count ?? 0), totalKobo: Number(row?.total ?? 0) };
}
