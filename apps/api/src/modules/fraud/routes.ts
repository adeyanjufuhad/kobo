// Admin fraud routes (API.md "Admin", SEC-5) and the review retry cron (API.md "Cron").
// GET /v1/admin/ledger-check is David's (ledger/routes.ts, PR #17).
import {
  ResolveFraudCaseRequest,
  type FraudCaseResponse,
  type FraudCasesResponse,
} from "@kobo/shared/api";
import { Hono } from "hono";
import { requireCron } from "../../lib/cron";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { rateLimit, requireAuth, requireRole } from "../auth";
import { getCase, listCases, resolveCase, retryPendingReviews } from "./service";

const limit = rateLimit({ max: 120, windowMs: 60_000, bucket: "api" });
const admin = [requireAuth, requireRole("admin"), limit] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function caseId(raw: string): string {
  if (!UUID.test(raw)) throw new ApiError("not_found", 404, "We couldn't find that case.");
  return raw;
}

export const fraudRoutes = new Hono<AppEnv>();

fraudRoutes.get("/admin/fraud-cases", ...admin, async (c) => {
  const status = c.req.query("status") ?? "open";
  if (status !== "open" && status !== "resolved") {
    throw new ApiError("invalid_input", 400, "Check status: use open or resolved.");
  }
  return c.json({ items: await listCases(status) } satisfies FraudCasesResponse, 200);
});

fraudRoutes.get("/admin/fraud-cases/:id", ...admin, async (c) => {
  const found = await getCase(caseId(c.req.param("id")));
  if (!found) throw new ApiError("not_found", 404, "We couldn't find that case.");
  return c.json({ case: found } satisfies FraudCaseResponse, 200);
});

fraudRoutes.post("/admin/fraud-cases/:id/resolve", ...admin, async (c) => {
  const id = caseId(c.req.param("id"));
  const raw: unknown = await c.req.json().catch(() => null);
  const parsed = ResolveFraudCaseRequest.safeParse(raw);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    throw new ApiError(
      "invalid_input",
      400,
      field === "action"
        ? "Check action: choose unfreeze or keep_frozen."
        : "Check note: write 5 to 500 characters on why.",
    );
  }
  const resolved = await resolveCase(id, c.var.user.id, parsed.data.action, parsed.data.note);
  return c.json({ case: resolved } satisfies FraudCaseResponse, 200);
});

fraudRoutes.post("/cron/retry-fraud-reviews", requireCron, async (c) => {
  return c.json(await retryPendingReviews(), 200);
});
