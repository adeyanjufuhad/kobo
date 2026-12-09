import type { HealthResponse } from "@kobo/shared/api";
import { Hono } from "hono";
import { env } from "./lib/env";
import { errorHandler, notFoundHandler } from "./lib/errors";

export function buildApp() {
  const app = new Hono().basePath("/v1");
  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  app.get("/health", (c) =>
    c.json({ ok: true, version: env.VERCEL_GIT_COMMIT_SHA ?? "dev" } satisfies HealthResponse),
  );

  // Modules mount here, one line per owner: app.route("/", authRoutes) etc.

  return app;
}
