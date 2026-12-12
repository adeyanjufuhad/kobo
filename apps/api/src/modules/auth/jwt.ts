// HS256 JWT signing and verification with hono/jwt (30-day expiry, API.md §1).
import { Role as RoleSchema, type Role } from "@kobo/shared/api";
import { sign, verify } from "hono/jwt";
import { env } from "../../lib/env";
import { ApiError } from "../../lib/errors";

export const JWT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

export interface JwtClaims {
  sub: string;
  role: Role;
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET || env.JWT_SECRET;
  if (!secret) {
    console.error("[auth] JWT_SECRET is not set");
    throw new ApiError("unavailable", 503);
  }
  return secret;
}

export async function signToken(
  claims: JwtClaims,
  opts?: { nowSec?: number; ttlSec?: number },
): Promise<string> {
  const nowSec = opts?.nowSec ?? Math.floor(Date.now() / 1000);
  const ttlSec = opts?.ttlSec ?? JWT_TTL_SECONDS;
  return sign(
    {
      sub: claims.sub,
      role: claims.role,
      iat: nowSec,
      exp: nowSec + ttlSec,
    },
    getJwtSecret(),
    "HS256",
  );
}

export async function verifyToken(token: string): Promise<JwtClaims> {
  if (!token) {
    throw new ApiError("unauthenticated", 401);
  }
  const secret = getJwtSecret();
  let payload: Record<string, unknown>;
  try {
    payload = (await verify(token, secret, "HS256")) as Record<string, unknown>;
  } catch {
    throw new ApiError("unauthenticated", 401);
  }
  if (typeof payload.sub !== "string" || payload.sub.length === 0) {
    throw new ApiError("unauthenticated", 401);
  }
  const parsedRole = RoleSchema.safeParse(payload.role);
  if (!parsedRole.success) {
    throw new ApiError("unauthenticated", 401);
  }
  return { sub: payload.sub, role: parsedRole.data };
}
