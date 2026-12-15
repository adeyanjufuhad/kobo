import type { HealthResponse } from "@kobo/shared/api";
import { Hono } from "hono";
import { env } from "./lib/env";
import { errorHandler, notFoundHandler } from "./lib/errors";
import type { AppEnv } from "./lib/hono-env";
import { allowanceRoutes } from "./modules/allowances";
import { authRoutes } from "./modules/auth";
import { botRoutes } from "./modules/bot";
import { fraudRoutes } from "./modules/fraud/routes";
import { ledgerRoutes } from "./modules/ledger";
import { nudgeRoutes } from "./modules/nudges";
import { novacMode, paymentsRoutes, payoutsPaused } from "./modules/payments";
import { payoutRoutes } from "./modules/payouts";
import { settlementRoutes } from "./modules/settlement";

export function buildApp() {
  const app = new Hono<AppEnv>().basePath("/v1");
  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  app.get("/health", (c) =>
    c.json({
      ok: true,
      version: env.VERCEL_GIT_COMMIT_SHA ?? "dev",
      novac: novacMode(),
      cashOuts: payoutsPaused() ? "paused" : "on",
    } satisfies HealthResponse),
  );

  // Modules mount here, one line per owner: app.route("/", authRoutes) etc.
  app.route("/", authRoutes);
  app.route("/", ledgerRoutes);
  app.route("/", allowanceRoutes);
  app.route("/", settlementRoutes);
  app.route("/", botRoutes);
  app.route("/", fraudRoutes);
  app.route("/", paymentsRoutes);
  app.route("/", payoutRoutes);
  app.route("/", nudgeRoutes);

  return app;
}
