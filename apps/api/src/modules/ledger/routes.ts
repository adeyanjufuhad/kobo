// Ledger HTTP routes: GET /v1/transactions and GET /v1/admin/ledger-check (docs/API.md).
import type { LedgerCheckResponse, TransactionsResponse } from "@kobo/shared/api";
import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { rateLimit, requireAuth, requireRole } from "../auth";
import { ledgerCheck, listTransactions } from "./service";

const standardRateLimit = rateLimit({ max: 120, windowMs: 60_000, bucket: "api" });

export const ledgerRoutes = new Hono<AppEnv>();

ledgerRoutes.get("/transactions", requireAuth, standardRateLimit, async (c) => {
  const limitParam = c.req.query("limit");
  let limit = 20;
  if (limitParam !== undefined && limitParam !== "") {
    if (!/^\d+$/.test(limitParam)) {
      throw new ApiError(
        "invalid_input",
        400,
        "Check limit: must be a whole number from 1 to 100.",
      );
    }
    limit = Number(limitParam);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError("invalid_input", 400, "Check limit: must be between 1 and 100.");
    }
  }

  const beforeParam = c.req.query("before");
  let before: Date | undefined;
  if (beforeParam !== undefined && beforeParam !== "") {
    const parsed = new Date(beforeParam);
    if (Number.isNaN(parsed.getTime())) {
      throw new ApiError("invalid_input", 400, "Check before: must be a valid ISO timestamp.");
    }
    before = parsed;
  }

  const rows = await listTransactions(c.var.user.id, { limit: limit + 1, before });
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextBefore = hasMore ? items[items.length - 1]!.at : null;

  return c.json({ items, nextBefore } satisfies TransactionsResponse, 200);
});

ledgerRoutes.get(
  "/admin/ledger-check",
  requireAuth,
  requireRole("admin"),
  standardRateLimit,
  async (c) => {
    const result = await ledgerCheck();
    return c.json(result satisfies LedgerCheckResponse, 200);
  },
);
