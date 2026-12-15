// POST /v1/cron/nudges (AI_LAYER.md §6). Vercel Cron sends GET; manual runs may POST.
import { type Context, Hono } from "hono";
import { requireCron } from "../../lib/cron";
import type { AppEnv } from "../../lib/hono-env";
import { runNudges } from "./service";

export const nudgeRoutes = new Hono<AppEnv>();

const handle = async (c: Context) => c.json(await runNudges(new Date()), 200);

nudgeRoutes.get("/cron/nudges", requireCron, handle);
nudgeRoutes.post("/cron/nudges", requireCron, handle);
