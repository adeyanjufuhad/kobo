// The bot's tables (DATA_MODEL.md §8): link codes, cash-out drafts and short chat memory.
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "../auth/schema";

export const botLinks = pgTable(
  "bot_links",
  {
    code: text("code").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex("bot_links_user_idx").on(t.userId)],
);

export const DRAFT_STATUSES = ["open", "confirmed", "cancelled", "expired"] as const;
export type DraftStatus = (typeof DRAFT_STATUSES)[number];

export const payoutDrafts = pgTable(
  "payout_drafts",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
    status: text("status").$type<DraftStatus>().notNull().default("open"),
    // DATA_MODEL.md §8 references payouts(id); that table comes with David's TASK-05.
    // TODO(D-05): add the foreign key when the payouts table exists.
    payoutId: uuid("payout_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "payout_drafts_status_check",
      sql`${t.status} in ('open','confirmed','cancelled','expired')`,
    ),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    chatId: bigint("chat_id", { mode: "number" }).notNull(),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("chat_messages_role_check", sql`${t.role} in ('user','assistant')`),
    index("chat_messages_chat_idx").on(t.chatId, t.createdAt.desc()),
  ],
);
