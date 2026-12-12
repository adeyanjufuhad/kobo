// Auth and device HTTP routes (docs/API.md "Auth and devices").
import {
  type IssuerKeyResponse,
  LoginRequest,
  type LoginResponse,
  type MeResponse,
  RegisterDeviceRequest,
  type RegisterDeviceResponse,
  RegisterRequest,
  type RegisterResponse,
} from "@kobo/shared/api";
import { type Context, Hono } from "hono";
import type { z } from "zod";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { rateLimit, requireAuth } from "./middleware";
import { getIssuerPublicKeyHex, getUser, login, register, registerDevice } from "./service";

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

const authRateLimit = rateLimit({ max: 10, windowMs: 60_000, bucket: "auth" });
const standardRateLimit = rateLimit({ max: 120, windowMs: 60_000, bucket: "api" });

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/auth/register", authRateLimit, async (c) => {
  const body = await parseJsonBody(c, RegisterRequest);
  const result = await register(body);
  return c.json(result satisfies RegisterResponse, 201);
});

authRoutes.post("/auth/login", authRateLimit, async (c) => {
  const body = await parseJsonBody(c, LoginRequest);
  const result = await login(body);
  return c.json(result satisfies LoginResponse, 200);
});

authRoutes.get("/me", requireAuth, standardRateLimit, async (c) => {
  const user = await getUser(c.var.user.id);
  if (!user) {
    throw new ApiError("unauthenticated", 401);
  }
  // TODO(TASK-02): replace placeholder balances with ledger.getBalances(user.id)
  // Imported here, not at the top, so auth and allowances don't import each other at load time.
  const { openAllowanceSummary } = await import("../allowances");
  return c.json(
    {
      user,
      balances: { walletKobo: 0, offlineReservedKobo: 0 },
      openAllowances: await openAllowanceSummary(user.id),
    } satisfies MeResponse,
    200,
  );
});

authRoutes.post("/devices", requireAuth, standardRateLimit, async (c) => {
  const body = await parseJsonBody(c, RegisterDeviceRequest);
  const { deviceId, created } = await registerDevice(
    c.var.user.id,
    body.devicePublicKey,
    body.label,
  );
  return c.json({ deviceId } satisfies RegisterDeviceResponse, created ? 201 : 200);
});

authRoutes.get("/issuer-key", standardRateLimit, (c) => {
  const publicKey = getIssuerPublicKeyHex();
  return c.json({ publicKey } satisfies IssuerKeyResponse, 200);
});
