// Linking a Telegram chat to a Kobo account with a 6-digit code (AI_LAYER.md §4.1).
import { randomInt } from "node:crypto";
import type { User } from "@kobo/shared/api";
import { and, eq, gt, lt, lte } from "drizzle-orm";
import { getDb } from "../../db/client";
import { getUser, getUserByTelegramChat, setTelegramChat } from "../auth";
import { botLinks } from "./schema";

export const CODE_TTL_MS = 10 * 60 * 1000;
const WRONG_CODE_LIMIT = 5;
const WRONG_CODE_WINDOW_MS = 60 * 60 * 1000;

/** One active code per user: the old one is replaced. The code comes from `crypto.randomInt`. */
export async function createLinkCode(
  userId: string,
  now: Date = new Date(),
): Promise<{ code: string; expiresAt: Date }> {
  const db = getDb();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
  await db.delete(botLinks).where(eq(botLinks.userId, userId));
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    // An expired code may still hold this number until the cleanup cron runs.
    await db.delete(botLinks).where(and(eq(botLinks.code, code), lt(botLinks.expiresAt, now)));
    const inserted = await db
      .insert(botLinks)
      .values({ code, userId, expiresAt })
      .onConflictDoNothing()
      .returning({ code: botLinks.code });
    if (inserted.length > 0) return { code, expiresAt };
  }
  throw new Error("[bot] could not find a free link code in 5 tries");
}

// Wrong-code throttle: per chat, in memory per instance, like the API's rate limits (API.md §1).
const wrongCodes = new Map<number, number[]>();

export function isThrottled(chatId: number, now: Date = new Date()): boolean {
  const recent = (wrongCodes.get(chatId) ?? []).filter(
    (t) => now.getTime() - t < WRONG_CODE_WINDOW_MS,
  );
  wrongCodes.set(chatId, recent);
  return recent.length >= WRONG_CODE_LIMIT;
}

function recordWrongCode(chatId: number, now: Date): void {
  wrongCodes.set(chatId, [...(wrongCodes.get(chatId) ?? []), now.getTime()]);
}

export function resetLinkThrottle(): void {
  wrongCodes.clear();
}

/**
 * `/start <code>` or `/link <code>`. A chat belongs to one user: if it was linked to someone else,
 * they're unlinked first. The code is single use.
 */
export async function linkChat(
  chatId: number,
  code: string,
  now: Date = new Date(),
): Promise<User | null> {
  const db = getDb();
  const valid = /^\d{6}$/.test(code)
    ? await db
        .delete(botLinks)
        .where(and(eq(botLinks.code, code), gt(botLinks.expiresAt, now)))
        .returning({ userId: botLinks.userId })
    : [];
  const userId = valid[0]?.userId;
  if (!userId) {
    recordWrongCode(chatId, now);
    return null;
  }
  const previous = await getUserByTelegramChat(chatId);
  if (previous && previous.id !== userId) await setTelegramChat(previous.id, null);
  await setTelegramChat(userId, chatId);
  return getUser(userId);
}

/** `/unlink` and `DELETE /v1/bot/link`: clears the chat and any unused code. */
export async function unlinkUser(userId: string): Promise<void> {
  await setTelegramChat(userId, null);
  await getDb().delete(botLinks).where(eq(botLinks.userId, userId));
}

/** For the cleanup cron. */
export async function deleteExpiredCodes(now: Date = new Date()): Promise<number> {
  const rows = await getDb()
    .delete(botLinks)
    .where(lte(botLinks.expiresAt, now))
    .returning({ code: botLinks.code });
  return rows.length;
}
