// Payouts and vendor bank HTTP routes (docs/API.md "Money out" and Cron).
import {
  type BanksResponse,
  CreatePayoutRequest,
  type PayoutResponse,
  type PayoutsListResponse,
  type PollPayoutsResponse,
  SetVendorBankRequest,
  type VendorBankResponse,
} from "@kobo/shared/api";
import { type Context, Hono } from "hono";
import type { z } from "zod";
import { requireCron } from "../../lib/cron";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { payoutLimits } from "../../lib/payout-limits";
import { rateLimit, rejectFrozen, requireAuth, requireRole } from "../auth";
import { getPayout, listBanks, pollPendingPayouts, requestPayout, setVendorBank } from "./service";

async function parseJsonBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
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
    const reason = issue?.message ?? "is not valid";
    throw new ApiError("invalid_input", 400, `Check ${field}: ${reason}.`);
  }
  return parsed.data;
}

const standardRateLimit = rateLimit({ max: 120, windowMs: 60_000, bucket: "api" });

export const payoutRoutes = new Hono<AppEnv>();

payoutRoutes.get("/banks", requireAuth, standardRateLimit, async (c) => {
  const banks = await listBanks();
  return c.json({ banks } satisfies BanksResponse, 200);
});

payoutRoutes.put(
  "/vendor/bank",
  requireAuth,
  requireRole("vendor"),
  rejectFrozen,
  standardRateLimit,
  async (c) => {
    const body = await parseJsonBody(c, SetVendorBankRequest);
    const result = await setVendorBank(c.var.user.id, body);
    return c.json(result satisfies VendorBankResponse, 200);
  },
);

payoutRoutes.post(
  "/payouts",
  requireAuth,
  requireRole("vendor"),
  rejectFrozen,
  standardRateLimit,
  async (c) => {
    const idempotencyKey = c.req.header("Idempotency-Key")?.trim();
    if (!idempotencyKey) {
      throw new ApiError("invalid_input", 400, "Check Idempotency-Key: header is required.");
    }
    const body = await parseJsonBody(c, CreatePayoutRequest);
    const payout = await requestPayout(c.var.user.id, body.amountKobo, idempotencyKey);
    return c.json({ payout } satisfies PayoutResponse, 201);
  },
);

payoutRoutes.get("/payouts", requireAuth, standardRateLimit, async (c) => {
  const items = await getPayout(c.var.user.id);
  return c.json({ items, limits: payoutLimits() } satisfies PayoutsListResponse, 200);
});

payoutRoutes.get("/payouts/:id", requireAuth, standardRateLimit, async (c) => {
  const payout = await getPayout(c.var.user.id, c.req.param("id"));
  if (!payout) throw new ApiError("not_found", 404);
  return c.json({ payout } satisfies PayoutResponse, 200);
});

const handlePollCron = async (c: Context) => {
  const result = await pollPendingPayouts(new Date());
  return c.json(result satisfies PollPayoutsResponse, 200);
};

// Vercel Cron sends GET; manual triggers may send POST (DEPLOY.md §6).
payoutRoutes.get("/cron/poll-payouts", requireCron, handlePollCron);
payoutRoutes.post("/cron/poll-payouts", requireCron, handlePollCron);
