// TEMPORARY (until David's TASK-02 lands): the ledger tables from DATA_MODEL.md §2, so
// allowances and settlement can run and be tested. David's TASK-02 replaces this module whole.
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "../auth/schema";

export const ACCOUNT_KINDS = [
  "wallet",
  "offline_reserved",
  "novac_clearing",
  "payout_clearing",
  "kobo_fees",
  "fraud_loss",
] as const;

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey(),
    ownerId: uuid("owner_id").references(() => users.id),
    kind: text("kind").$type<(typeof ACCOUNT_KINDS)[number]>().notNull(),
  },
  (t) => [
    unique("accounts_owner_kind_unique").on(t.ownerId, t.kind),
    uniqueIndex("accounts_system_kind_idx")
      .on(t.kind)
      .where(sql`${t.ownerId} is null`),
    check(
      "accounts_kind_check",
      sql`${t.kind} in ('wallet','offline_reserved','novac_clearing','payout_clearing','kobo_fees','fraud_loss')`,
    ),
  ],
);

export const journals = pgTable(
  "journals",
  {
    id: uuid("id").primaryKey(),
    kind: text("kind").notNull(),
    ref: text("ref").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("journals_kind_ref_unique").on(t.kind, t.ref)],
);

export const postings = pgTable(
  "postings",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    journalId: uuid("journal_id")
      .notNull()
      .references(() => journals.id),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
  },
  (t) => [
    index("postings_account_idx").on(t.accountId),
    index("postings_journal_idx").on(t.journalId),
    check("postings_amount_nonzero", sql`${t.amountKobo} <> 0`),
  ],
);
