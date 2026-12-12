// Auth and rate-limiting middlewares used across every API route module.
import type { Role } from "@kobo/shared/api";
import type { MiddlewareHandler } from "hono";
import { ApiError } from "../../lib/errors";
import type { AppEnv } from "../../lib/hono-env";
import { verifyToken } from "./jwt";
import { getUser } from "./service";

// Auth middlewares (SEC-5, SEC-6) ------------------------------------------------------------

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const header = c.req.header("Authorization");
  if (!header || !header.startsWith("Bearer ")) {
    throw new ApiError("unauthenticated", 401);
  }
  const token = header.slice("Bearer ".length).trim();
  const claims = await verifyToken(token);
  const user = await getUser(claims.sub);
  if (!user) {
    throw new ApiError("unauthenticated", 401);
  }
  c.set("user", {
    id: user.id,
    role: user.role,
    frozen: user.frozen,
  });
  await next();
};

export function requireRole(...roles: Role[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get("user");
    if (!user) {
      throw new ApiError("unauthenticated", 401);
    }
    if (!roles.includes(user.role)) {
      throw new ApiError("forbidden", 403);
    }
    await next();
  };
}

export const rejectFrozen: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get("user");
  if (!user) {
    throw new ApiError("unauthenticated", 401);
  }
  if (user.frozen) {
    throw new ApiError("account_frozen", 403);
  }
  await next();
};

// In-memory sliding-window rate limiter (API.md §1, SECURITY.md §8) --------------------------

export interface RateLimitOptions {
  /** Max requests allowed inside `windowMs`. */
  max: number;
  /** Window duration in milliseconds (default 60_000). */
  windowMs?: number;
  /** Bucket name to isolate auth vs general limits. */
  bucket?: string;
}

const DEFAULT_WINDOW_MS = 60_000;
const buckets = new Map<string, number[]>();

export function resetRateLimits(): void {
  buckets.clear();
}

function getClientIp(headers: { get(name: string): string | undefined }): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

function recordHit(key: string, now: number, windowMs: number, max: number): boolean {
  const cutoff = now - windowMs;
  const existing = buckets.get(key);
  const recent = existing ? existing.filter((t) => t > cutoff) : [];
  if (recent.length >= max) {
    buckets.set(key, recent);
    return false;
  }
  recent.push(now);
  buckets.set(key, recent);
  return true;
}

export function rateLimit(opts: RateLimitOptions): MiddlewareHandler<AppEnv> {
  const windowMs = opts.windowMs ?? DEFAULT_WINDOW_MS;
  const bucket = opts.bucket ?? "default";

  return async (c, next) => {
    const now = Date.now();
    const ip = getClientIp({ get: (name) => c.req.header(name) });
    const ipKey = `${bucket}:ip:${ip}`;
    if (!recordHit(ipKey, now, windowMs, opts.max)) {
      throw new ApiError("rate_limited", 429);
    }

    const user = c.get("user");
    if (user) {
      const userKey = `${bucket}:user:${user.id}`;
      if (!recordHit(userKey, now, windowMs, opts.max)) {
        throw new ApiError("rate_limited", 429);
      }
    }

    await next();
  };
}
