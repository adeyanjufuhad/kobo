// Settlement routes (API.md "Offline" and the vendor summary).
import { SettleRequest, type SettleResponse, type VendorSummary } from "@kobo/shared/api";
import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { rateLimit, requireAuth, requireRole } from "../auth";
import { getVendorSummary, lagosToday, settleTokens } from "./service";

const limit = rateLimit({ max: 120, windowMs: 60_000, bucket: "api" });

export const settlementRoutes = new Hono<AppEnv>();

settlementRoutes.post("/settlements", requireAuth, limit, async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError("invalid_input", 400, "Check request: body must be valid JSON.");
  }
  const parsed = SettleRequest.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(
      "invalid_input",
      400,
      "Check tokens: send 1 to 100 codes, each up to 1,000 characters.",
    );
  }
  const header = c.req.header("X-Kobo-Pending-Count");
  const pending = header !== undefined && /^\d{1,6}$/.test(header) ? Number(header) : undefined;
  const results = await settleTokens(parsed.data.tokens, {
    userId: c.var.user.id,
    pendingCount: pending,
  });
  return c.json({ results } satisfies SettleResponse, 200);
});

settlementRoutes.get("/vendor/summary", requireAuth, requireRole("vendor"), limit, async (c) => {
  const date = c.req.query("date") ?? lagosToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    throw new ApiError("invalid_input", 400, "Check date: use YYYY-MM-DD.");
  }
  return c.json((await getVendorSummary(c.var.user.id, date)) satisfies VendorSummary, 200);
});
