// Payments routes (API.md "Money in", PAYMENTS.md §3.3).
import { CardTopupRequest, type CardTopupResponse } from "@kobo/shared/api";
import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { getUser, rateLimit, rejectFrozen, requireAuth, requireRole } from "../auth";
import { getOrCreateVirtualAccount, handleWebhook, replayEvent, startCardTopup } from "./service";

const limit = rateLimit({ max: 120, windowMs: 60_000, bucket: "api" });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const paymentsRoutes = new Hono<AppEnv>();

paymentsRoutes.post("/topups/account", requireAuth, rejectFrozen, limit, async (c) => {
  const user = await getUser(c.get("user").id);
  if (!user) throw new ApiError("unauthenticated", 401);
  return c.json(await getOrCreateVirtualAccount(user));
});

paymentsRoutes.post("/topups/card", requireAuth, rejectFrozen, limit, async (c) => {
  const parsed = CardTopupRequest.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    throw new ApiError(
      "invalid_input",
      400,
      `Check amountKobo: ${parsed.error.issues[0]?.message ?? "is not valid"}.`,
    );
  }
  const user = await getUser(c.get("user").id);
  if (!user) throw new ApiError("unauthenticated", 401);
  const started = await startCardTopup(user, parsed.data.amountKobo);
  return c.json(started satisfies CardTopupResponse);
});

// Public: Novac calls this. The raw body is read before anything parses it (§3.3 step 1).
paymentsRoutes.post("/webhooks/novac", async (c) => {
  const raw = await c.req.text();
  const result = await handleWebhook(raw, c.req.raw.headers, c.req.url);
  if (result.status === 401) throw new ApiError("unauthenticated", 401);
  return c.json({ ok: true });
});

paymentsRoutes.post(
  "/admin/novac-events/:id/replay",
  requireAuth,
  requireRole("admin"),
  limit,
  async (c) => {
    const id = c.req.param("id");
    const event = UUID.test(id) ? await replayEvent(id) : null;
    if (!event) throw new ApiError("not_found", 404, "We couldn't find that event.");
    return c.json({ event });
  },
);
