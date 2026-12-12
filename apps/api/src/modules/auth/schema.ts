// Users and devices tables (docs/DATA_MODEL.md §1).
import type { Role } from "@kobo/shared/api";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  customType,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const bytea = customType<{
  data: Uint8Array;
  driverData: Buffer | Uint8Array | string;
}>({
  dataType() {
    return "bytea";
  },
  toDriver(value: Uint8Array): Buffer {
    return Buffer.from(value);
  },
  fromDriver(value: Buffer | Uint8Array | string): Uint8Array {
    if (value instanceof Uint8Array) return new Uint8Array(value);
    if (typeof value === "string") {
      const hex = value.startsWith("\\x") ? value.slice(2) : value;
      return Uint8Array.from(Buffer.from(hex, "hex"));
    }
    throw new Error("Unexpected bytea value from driver");
  },
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    phone: text("phone").notNull().unique(),
    matric: text("matric"),
    pinHash: text("pin_hash").notNull(),
    role: text("role").$type<Role>().notNull(),
    businessName: text("business_name"),
    frozenAt: timestamp("frozen_at", { withTimezone: true }),
    frozenReason: text("frozen_reason"),
    failedPinCount: integer("failed_pin_count").notNull().default(0),
    pinLockedUntil: timestamp("pin_locked_until", { withTimezone: true }),
    telegramChatId: bigint("telegram_chat_id", { mode: "number" }).unique(),
    bankCode: text("bank_code"),
    bankName: text("bank_name"),
    bankAccountNumber: text("bank_account_number"),
    bankAccountName: text("bank_account_name"),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    lastSyncPendingCount: integer("last_sync_pending_count"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("users_role_check", sql`${table.role} in ('student','vendor','admin')`)],
);

export const devices = pgTable(
  "devices",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    publicKey: bytea("public_key").notNull().unique(),
    label: text("label"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("devices_user_idx").on(table.userId)],
);

export type UserRow = typeof users.$inferSelect;
export type DeviceRow = typeof devices.$inferSelect;
