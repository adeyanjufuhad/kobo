// Allowance routes (API.md "Offline") and the release cron.
import {
  AllowanceRequest,
  CloseAllowanceRequest,
  type AllowanceResponse,
  type CloseAllowanceResponse,
  type CurrentAllowanceResponse,
} from "@kobo/shared/api";
import { type Context, Hono } from "hono";
import type { z } from "zod";
import { requireCron } from "../../lib/cron";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { rateLimit, rejectFrozen, requireAuth, requireRole } from "../auth";
import { closeAllowance, currentAllowance, issueAllowance, releaseExpired } from "./service";

async function body<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError("invalid_input", 400, "Check request: body must be valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path?.length ? issue.path.join(".") : "input";
    throw new ApiError(
      "invalid_input",
      400,
      `Check ${field}: ${issue?.message ?? "is not valid"}.`,
    );
  }
  return parsed.data;
}

const limit = rateLimit({ max: 120, windowMs: 60_000, bucket: "api" });

export const allowanceRoutes = new Hono<AppEnv>();

allowanceRoutes.post(
  "/allowances",
  requireAuth,
  requireRole("student"),
  rejectFrozen,
  limit,
  async (c) => {
    const { deviceId, amountKobo } = await body(c, AllowanceRequest);
    const result = await issueAllowance(c.var.user.id, deviceId, amountKobo);
    return c.json(result satisfies AllowanceResponse, 201);
  },
);

allowanceRoutes.get("/allowances/current", requireAuth, limit, async (c) => {
  const deviceId = c.req.query("deviceId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(deviceId)) {
    throw new ApiError("invalid_input", 400, "Check deviceId: must be this phone's id.");
  }
  const current = await currentAllowance(c.var.user.id, deviceId);
  if (!current) throw new ApiError("not_found", 404);
  return c.json(current satisfies CurrentAllowanceResponse, 200);
});

allowanceRoutes.post("/allowances/:id/close", requireAuth, limit, async (c) => {
  const id = c.req.param("id").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(id)) throw new ApiError("not_found", 404);
  const { tokens } = await body(c, CloseAllowanceRequest);
  const result = await closeAllowance(c.var.user.id, id, tokens);
  return c.json(result satisfies CloseAllowanceResponse, 200);
});

// Vercel Cron sends GET (DEPLOY.md §6); POST works too for running it by hand.
allowanceRoutes.on(["GET", "POST"], "/cron/release-allowances", requireCron, async (c) => {
  return c.json(await releaseExpired(), 200);
});
