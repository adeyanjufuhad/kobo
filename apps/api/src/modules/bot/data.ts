// Reads the bot needs from modules whose contract doesn't offer them yet. Each adapter says
// which task replaces it; nothing outside the bot module imports this file.
import type { ErrorCode } from "@kobo/shared/errors";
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
 * TODO(D-05): call `payouts.requestPayout(userId, amountKobo, idempotencyKey)` once David's
 * TASK-05 is merged. Until then nothing moves and the person is told so plainly.
 */
export async function requestPayout(
  userId: string,
  amountKobo: number,
  idempotencyKey: string,
): Promise<PayoutResult> {
  console.warn(`[bot] cash-out ${idempotencyKey} for ${userId} not sent: payouts not merged yet`);
  return {
    ok: false,
    code: "unavailable",
    message: "Cash-out from Telegram isn't switched on yet. Your money is still in your wallet.",
  };
}

/** TODO(D-05): `payouts.listPayouts(userId)` filtered to pending, once TASK-05 is merged. */
export async function listPendingPayouts(_userId: string): Promise<{ amountKobo: number }[]> {
  return [];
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
