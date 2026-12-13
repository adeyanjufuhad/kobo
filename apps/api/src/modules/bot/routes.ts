// Bot routes (API.md "Bot" and the cleanup cron).
import { timingSafeEqual } from "node:crypto";
import { lt } from "drizzle-orm";
import { Hono } from "hono";
import type { Update } from "grammy/types";
import { getDb } from "../../db/client";
import { requireCron } from "../../lib/cron";
import { env } from "../../lib/env";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { rateLimit, requireAuth } from "../auth";
import { readyBot } from "./bot";
import { expireStaleDrafts } from "./drafts";
import { createLinkCode, deleteExpiredCodes, unlinkUser } from "./linking";
import { chatMessages } from "./schema";

const limit = rateLimit({ max: 120, windowMs: 60_000, bucket: "api" });
const CHAT_MEMORY_MS = 24 * 60 * 60 * 1000;

export const botRoutes = new Hono<AppEnv>();

/** SEC-4: the secret header first, compared in constant time after a length check. */
function secretMatches(given: string | undefined, expected: string): boolean {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

botRoutes.post("/bot/telegram", async (c) => {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[bot] TELEGRAM_WEBHOOK_SECRET is not set");
    throw new ApiError("unavailable", 503);
  }
  if (!secretMatches(c.req.header("X-Telegram-Bot-Api-Secret-Token"), secret)) {
    throw new ApiError("unauthenticated", 401);
  }
  // Always 200 from here, so Telegram doesn't resend an update that broke a handler.
  let update: Update | undefined;
  try {
    update = (await c.req.json()) as Update;
    const bot = await readyBot();
    await bot.handleUpdate(update);
  } catch (err) {
    console.error(
      `[bot] update ${update?.update_id ?? "?"} failed`,
      err instanceof Error ? err.message : err,
    );
  }
  return c.json({ ok: true }, 200);
});

botRoutes.post("/bot/link-code", requireAuth, limit, async (c) => {
  const bot = await readyBot();
  const { code, expiresAt } = await createLinkCode(c.var.user.id);
  return c.json(
    {
      code,
      expiresAt: expiresAt.toISOString(),
      botUrl: `https://t.me/${bot.botInfo.username}?start=${code}`,
    },
    200,
  );
});

botRoutes.delete("/bot/link", requireAuth, limit, async (c) => {
  await unlinkUser(c.var.user.id);
  return c.body(null, 204);
});

// Vercel Cron sends GET (DEPLOY.md §6); POST works too for running it by hand.
botRoutes.on(["GET", "POST"], "/cron/cleanup", requireCron, async (c) => {
  const now = new Date();
  const codes = await deleteExpiredCodes(now);
  const messages = await getDb()
    .delete(chatMessages)
    .where(lt(chatMessages.createdAt, new Date(now.getTime() - CHAT_MEMORY_MS)))
    .returning({ id: chatMessages.id });
  const drafts = await expireStaleDrafts(now);
  return c.json({ codes, messages: messages.length, drafts }, 200);
});
