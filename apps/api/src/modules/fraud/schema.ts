// fraud_cases (DATA_MODEL.md §8, AI_LAYER.md §5): one row per proven cheat, unique per
// (allowance, seq) so re-uploads of the same tokens never open a second case.
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, users } from "../auth/schema";

export const SUGGESTED_ACTIONS = ["keep_frozen", "unfreeze_with_warning", "needs_human"] as const;
export type SuggestedAction = (typeof SUGGESTED_ACTIONS)[number];
export const CONFIDENCES = ["low", "medium", "high"] as const;
export type Confidence = (typeof CONFIDENCES)[number];
export type Resolution = "unfreeze" | "keep_frozen";

export const fraudCases = pgTable(
  "fraud_cases",
  {
    id: uuid("id").primaryKey(),
    payerId: uuid("payer_id")
      .notNull()
      .references(() => users.id),
    allowanceId: bytea("allowance_id").notNull(),
    seq: integer("seq").notNull(),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull(),
    summary: text("summary"),
    messageToUser: text("message_to_user"),
    suggestedAction: text("suggested_action").$type<SuggestedAction>(),
    confidence: text("confidence").$type<Confidence>(),
    likelyInnocentReason: text("likely_innocent_reason"),
    reviewAttempts: integer("review_attempts").notNull().default(0),
    status: text("status").$type<"open" | "resolved">().notNull().default("open"),
    resolution: text("resolution").$type<Resolution>(),
    resolutionNote: text("resolution_note"),
    resolvedBy: uuid("resolved_by").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("fraud_cases_allowance_seq_unique").on(t.allowanceId, t.seq),
    index("fraud_cases_status_idx").on(t.status, t.createdAt),
    check(
      "fraud_cases_suggested_action_check",
      sql`${t.suggestedAction} in ('keep_frozen','unfreeze_with_warning','needs_human')`,
    ),
    check("fraud_cases_confidence_check", sql`${t.confidence} in ('low','medium','high')`),
    check("fraud_cases_status_check", sql`${t.status} in ('open','resolved')`),
    check("fraud_cases_resolution_check", sql`${t.resolution} in ('unfreeze','keep_frozen')`),
  ],
);
