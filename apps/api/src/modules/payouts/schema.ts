// Payouts table (docs/DATA_MODEL.md §5).
import type { PayoutStatus } from "@kobo/shared/api";
import { sql } from "drizzle-orm";
import { bigint, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "../auth/schema";

export const payouts = pgTable(
  "payouts",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    idempotencyKey: uuid("idempotency_key").notNull().unique(),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
    bankCode: text("bank_code").notNull(),
    bankName: text("bank_name").notNull(),
    accountNumber: text("account_number").notNull(),
    accountName: text("account_name"),
    status: text("status").$type<PayoutStatus>().notNull(),
    novacRef: text("novac_ref"),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("payouts_status_check", sql`${table.status} in ('pending','succeeded','failed')`),
    index("payouts_pending_idx")
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export type PayoutRow = typeof payouts.$inferSelect;
