// Allowances (DATA_MODEL.md §4): offline money signed for one device.
import { sql } from "drizzle-orm";
import { bigint, index, integer, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { bytea, devices, users } from "../auth/schema";

export const allowances = pgTable(
  "allowances",
  {
    id: bytea("id").primaryKey(), // 16 bytes
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
    maxPaymentKobo: bigint("max_payment_kobo", { mode: "number" }).notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // Running total of every settled token (payment_tokens + conflicting_tokens).
    settledKobo: bigint("settled_kobo", { mode: "number" }).notNull().default(0),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closingSeq: integer("closing_seq"),
    releasedKobo: bigint("released_kobo", { mode: "number" }),
    releasedAt: timestamp("released_at", { withTimezone: true }),
  },
  (t) => [
    index("allowances_device_open_idx")
      .on(t.deviceId)
      .where(sql`${t.closedAt} is null and ${t.releasedAt} is null`),
    index("allowances_user_idx").on(t.userId),
  ],
);

export type AllowanceRow = typeof allowances.$inferSelect;
