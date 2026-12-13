// Cron endpoints (API.md "Cron"): only Vercel Cron, with `Authorization: Bearer <CRON_SECRET>`.
import { timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import { env } from "./env";
import { ApiError } from "./errors";

export const requireCron: MiddlewareHandler = async (c, next) => {
  const secret = process.env.CRON_SECRET || env.CRON_SECRET;
  if (!secret) {
    console.error("[cron] CRON_SECRET is not set");
    throw new ApiError("unavailable", 503);
  }
  const given = Buffer.from(c.req.header("Authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new ApiError("unauthenticated", 401);
  }
  await next();
};
