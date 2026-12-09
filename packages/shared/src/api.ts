// The API contract (docs/API.md). zod schemas shared by the web app, the API and the bot.
import { z } from "zod";

// GET /v1/health (public)
export const HealthResponse = z.object({ ok: z.literal(true), version: z.string() });
export type HealthResponse = z.infer<typeof HealthResponse>;
