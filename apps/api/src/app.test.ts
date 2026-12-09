import { ERROR_CODES } from "@kobo/shared/errors";
import { HealthResponse } from "@kobo/shared/api";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { ApiError } from "./lib/errors";

describe("GET /v1/health", () => {
  it("returns ok", async () => {
    const res = await buildApp().request("/v1/health");
    expect(res.status).toBe(200);
    expect(HealthResponse.parse(await res.json()).ok).toBe(true);
  });
});

describe("errors (ERR-1)", () => {
  it("answers an unknown route with 404 in the error shape", async () => {
    const res = await buildApp().request("/v1/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: "not_found", message: ERROR_CODES.not_found },
    });
  });

  it("uses the default message for an ApiError without one", async () => {
    const app = buildApp();
    app.get("/boom", () => {
      throw new ApiError("forbidden", 403);
    });
    const res = await app.request("/v1/boom");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: { code: "forbidden", message: "You can't do that." },
    });
  });

  it("keeps an ApiError's own message", async () => {
    const app = buildApp();
    app.get("/boom", () => {
      throw new ApiError("invalid_input", 400, "Check amount: it must be more than ₦0.");
    });
    const res = await app.request("/v1/boom");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: "invalid_input", message: "Check amount: it must be more than ₦0." },
    });
  });

  it("hides unexpected errors behind a 500 internal", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const app = buildApp();
    app.get("/boom", () => {
      throw new Error("database password is hunter2");
    });
    const res = await app.request("/v1/boom");
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: { code: "internal", message: ERROR_CODES.internal } });
    expect(JSON.stringify(body)).not.toContain("hunter2");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
