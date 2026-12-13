// Payments tables (DATA_MODEL.md §3): each person's permanent Novac account, and every webhook
// Novac sends us, stored once by event_key so an event is processed exactly once (MONEY-3).
import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "../auth/schema";

export const virtualAccounts = pgTable("virtual_accounts", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  providerRef: text("provider_ref").notNull().unique(),
  bankName: text("bank_name").notNull(),
  accountNumber: text("account_number").notNull().unique(),
  accountName: text("account_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const novacEvents = pgTable("novac_events", {
  id: uuid("id").primaryKey(),
  eventKey: text("event_key").notNull().unique(),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<unknown>().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  error: text("error"),
});
