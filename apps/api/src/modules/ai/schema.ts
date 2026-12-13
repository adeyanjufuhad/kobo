// ai_calls (DATA_MODEL.md §8, AI_LAYER.md §1 rule 6): one row per model attempt, so the team
// can see how much of the shared free quota is left.
import { sql } from "drizzle-orm";
import {
  bigserial,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const aiCalls = pgTable(
  "ai_calls",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id"),
    route: text("route").$type<"assistant" | "fraud">().notNull(),
    model: text("model").notNull(),
    promptTokens: integer("prompt_tokens"),
    completionTokens: integer("completion_tokens"),
    status: text("status").$type<"ok" | "rate_limited" | "error">().notNull(),
    remainingTokensPerMin: integer("remaining_tokens_per_min"),
    latencyMs: integer("latency_ms").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("ai_calls_route_check", sql`${t.route} in ('assistant','fraud')`),
    check("ai_calls_status_check", sql`${t.status} in ('ok','rate_limited','error')`),
    index("ai_calls_user_day_idx").on(t.userId, t.createdAt),
  ],
);
