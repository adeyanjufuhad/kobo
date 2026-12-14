// Reads the bot needs from modules whose contract doesn't offer them yet. Each adapter says
// which task replaces it; nothing outside the bot module imports this file.
import type { ErrorCode } from "@kobo/shared/errors";
import { ApiError } from "../../lib/errors";
import { eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import { users } from "../../db/schema";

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
 * TODO(D-02): a student's payments today from `ledger.listTransactions`, once David's TASK-02 is
 * merged. Until then the bot says the list is coming rather than showing made-up numbers (UI-12).
 */
export async function getStudentToday(
  _userId: string,
): Promise<{ count: number; totalKobo: number } | null> {
  return null;
}
