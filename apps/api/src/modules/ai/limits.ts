// AI_LAYER.md §2 "Daily cap": AI_DAILY_MESSAGE_LIMIT free-text messages per user per Lagos day
// (default 50). Counted from the person's own messages in chat_messages (kept 24 hours, §4.7),
// which counts messages rather than model attempts.
import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "../../db/client";
import { env } from "../../lib/env";
import { chatMessages } from "../bot/schema";
import { lagosToday } from "../settlement";

export const DEFAULT_DAILY_LIMIT = 50;

export const dailyLimit = (): number =>
  Number(process.env.AI_DAILY_MESSAGE_LIMIT) || env.AI_DAILY_MESSAGE_LIMIT || DEFAULT_DAILY_LIMIT;

/** 00:00 today in Lagos (UTC+1 all year). */
export const lagosDayStart = (now: Date = new Date()): Date =>
  new Date(`${lagosToday(now)}T00:00:00+01:00`);

export async function messagesToday(chatId: number, now: Date = new Date()): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.chatId, chatId),
        eq(chatMessages.role, "user"),
        gte(chatMessages.createdAt, lagosDayStart(now)),
      ),
    );
  return row?.n ?? 0;
}

export async function overDailyCap(chatId: number, now: Date = new Date()): Promise<boolean> {
  return (await messagesToday(chatId, now)) >= dailyLimit();
}
