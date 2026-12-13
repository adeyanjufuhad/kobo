// ERR-1: one error shape, { error: { code, message } }, with the right HTTP status.
import { ERROR_CODES, type ErrorBody, type ErrorCode } from "@kobo/shared/errors";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class ApiError extends Error {
  constructor(
    public code: ErrorCode,
    public status: ContentfulStatusCode,
    message?: string,
    /** Extra top-level fields next to `error`, e.g. `{ allowanceId }` on allowance_open (API.md). */
    public extra?: Record<string, unknown>,
  ) {
    super(message ?? ERROR_CODES[code]);
    this.name = "ApiError";
  }
}

export function errorBody(code: ErrorCode, message?: string): ErrorBody {
  return { error: { code, message: message ?? ERROR_CODES[code] } };
}

export function errorHandler(err: Error, c: Context) {
  if (err instanceof ApiError) {
    return c.json({ ...errorBody(err.code, err.message), ...err.extra }, err.status);
  }
  if (err.name === "LedgerError" && (err as { code?: unknown }).code === "insufficient_funds") {
    return c.json(errorBody("insufficient_funds"), 409);
  }
  // ERR-3: the technical detail stays in the server log only.
  console.error(`[api] unhandled error on ${c.req.method} ${c.req.path}`, err);
  return c.json(errorBody("internal"), 500);
}

export function notFoundHandler(c: Context) {
  return c.json(errorBody("not_found"), 404);
}
