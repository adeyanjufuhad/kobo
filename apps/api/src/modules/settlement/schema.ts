// Settled payment tokens and the conflicting second tokens of double spends (DATA_MODEL.md §4).
import {
  bigint,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { allowances } from "../allowances/schema";
import { bytea, users } from "../auth/schema";

export const paymentTokens = pgTable(
  "payment_tokens",
  {
    allowanceId: bytea("allowance_id")
      .notNull()
      .references(() => allowances.id),
    seq: integer("seq").notNull(),
    token: text("token").notNull(),
    tokenHash: bytea("token_hash").notNull(),
    payerId: uuid("payer_id")
      .notNull()
      .references(() => users.id),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => users.id),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
    feeKobo: bigint("fee_kobo", { mode: "number" }).notNull(),
    createdAtDevice: timestamp("created_at_device", { withTimezone: true }).notNull(),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    settledAt: timestamp("settled_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.allowanceId, t.seq] }),
    index("payment_tokens_vendor_day_idx").on(t.vendorId, t.settledAt),
    index("payment_tokens_payer_idx").on(t.payerId),
  ],
);

export const conflictingTokens = pgTable(
  "conflicting_tokens",
  {
    id: uuid("id").primaryKey(),
    allowanceId: bytea("allowance_id").notNull(),
    seq: integer("seq").notNull(),
    token: text("token").notNull(),
    tokenHash: bytea("token_hash").notNull().unique(),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => users.id),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
    conflictsWith: bytea("conflicts_with").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("conflicting_tokens_vendor_idx").on(t.vendorId, t.createdAt)],
);
