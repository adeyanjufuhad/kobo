// AI_LAYER.md §4.3: the assistant's six tools. All read-only except draft_payout, which only
// makes a draft a person confirms with a button (AI-2). None takes a user id: run() gets the
// linked chat's user from code (AI-8).
import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { TransactionItem } from "@kobo/shared/api";
import { z } from "zod";
import { getDb } from "../../../db/client";
import { ApiError } from "../../../lib/errors";
import { payoutLimits } from "../../../lib/payout-limits";
import { openAllowanceSummary } from "../../allowances";
import { getUser } from "../../auth";
// drafts.ts directly, not the bot's index: the bot imports this module for free text.
import { createPayoutDraft } from "../../bot/drafts";
import { getPendingSyncCount, listPendingPayouts } from "../../bot/data";
import { formatLagos as lagosText, text } from "../../bot/format";
import { getBalances, listTransactions } from "../../ledger";
import { getVendorSummary, lagosToday } from "../../settlement";
import { paymentTokens } from "../../settlement/schema";
import type { Tool } from "../loop";
import { formatKobo } from "@kobo/shared/money";

const DAY_MS = 86_400_000;
const lagosMidnight = (date: string) => new Date(`${date}T00:00:00+01:00`);
const noArgs = z.object({}).strict();
const NO_PARAMS = { type: "object", properties: {}, required: [], additionalProperties: false };

// get_balances ----------------------------------------------------------------------------

export const getBalancesTool: Tool<z.infer<typeof noArgs>> = {
  name: "get_balances",
  description: "The person's wallet, offline money (and when it ends) and cash-outs on the way.",
  parameters: NO_PARAMS,
  args: noArgs,
  async run(userId) {
    const [b, open, pending] = await Promise.all([
      getBalances(userId),
      openAllowanceSummary(userId),
      listPendingPayouts(userId),
    ]);
    const ends = open.map((a) => Date.parse(a.expiresAt)).sort((x, y) => x - y)[0];
    return {
      walletKobo: b.walletKobo,
      offlineKobo: b.offlineReservedKobo,
      offlineEnds: ends === undefined ? null : lagosText(new Date(ends)),
      pendingPayoutKobo: pending.reduce((n, p) => n + p.amountKobo, 0),
    };
  },
};

// get_sales_summary -----------------------------------------------------------------------

const summaryArgs = z
  .object({
    date: z.union([
      z.literal("today"),
      z.literal("yesterday"),
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    ]),
    days: z.number().int().min(1).max(7),
  })
  .strict();

/** "today" and "yesterday" become Lagos dates in code, not by the model (TASK-03 §4). */
export function resolveDate(date: string, now: Date = new Date()): string {
  if (date === "today") return lagosToday(now);
  if (date === "yesterday") return lagosToday(new Date(now.getTime() - DAY_MS));
  return date;
}

export const getSalesSummaryTool: Tool<z.infer<typeof summaryArgs>> = {
  name: "get_sales_summary",
  description:
    "Totals for `days` days ending on `date`: a vendor's sales, fees and take-home, or a student's offline spending. Use days=7 for 'this week'.",
  parameters: {
    type: "object",
    properties: {
      date: { type: "string", description: '"today", "yesterday" or YYYY-MM-DD' },
      days: { type: "integer", minimum: 1, maximum: 7, description: "1 for a single day" },
    },
    required: ["date", "days"],
    additionalProperties: false,
  },
  args: summaryArgs,
  async run(userId, { date, days }) {
    const end = resolveDate(date);
    if (Number.isNaN(Date.parse(end))) return { error: "invalid_date" };
    const dates = Array.from({ length: days }, (_, i) =>
      lagosToday(new Date(lagosMidnight(end).getTime() + 12 * 3_600_000 - i * DAY_MS)),
    ).reverse();
    const user = await getUser(userId);
    const range = { from: dates[0]!, to: end };

    if (user?.role === "vendor") {
      const each = await Promise.all(dates.map((d) => getVendorSummary(userId, d)));
      const sum = (k: "count" | "salesKobo" | "feesKobo" | "netKobo") =>
        each.reduce((n, s) => n + s[k], 0);
      return {
        ...range,
        payments: sum("count"),
        salesKobo: sum("salesKobo"),
        feesKobo: sum("feesKobo"),
        netKobo: sum("netKobo"),
        waitingToSync: await getPendingSyncCount(userId),
      };
    }
    // A student's offline payments by when they paid (Lagos days); nothing waits on their side.
    const [row] = await getDb()
      .select({
        count: sql<number>`count(*)::int`,
        total: sql<number>`coalesce(sum(${paymentTokens.amountKobo}), 0)::bigint`,
      })
      .from(paymentTokens)
      .where(
        and(
          eq(paymentTokens.payerId, userId),
          gte(paymentTokens.createdAtDevice, lagosMidnight(range.from)),
          lt(paymentTokens.createdAtDevice, new Date(lagosMidnight(end).getTime() + DAY_MS)),
        ),
      );
    return { ...range, payments: Number(row?.count ?? 0), spentKobo: Number(row?.total ?? 0) };
  },
};

// list_transactions -----------------------------------------------------------------------

const KINDS: Record<"all" | "payments" | "topups" | "payouts", readonly string[] | null> = {
  all: null,
  payments: ["settlement", "fraud_cover"],
  topups: ["topup"],
  payouts: ["payout", "payout_failed"],
};

const LABEL: Record<string, string> = {
  topup: "Top-up",
  allowance_issue: "Loaded offline money",
  allowance_release: "Offline money back to wallet",
  settlement: "Offline payment",
  fraud_cover: "Covered a payment used twice",
  payout: "Cash-out",
  payout_failed: "Cash-out returned",
};

const listArgs = z
  .object({
    limit: z.number().int().min(1).max(10),
    kind: z.enum(["all", "payments", "topups", "payouts"]),
  })
  .strict();

/** How far back the assistant looks: the same rows as the web app's Activity. */
const LOOKBACK = 100;

/** The person's rows from the ledger's own list (the source Activity uses), newest first. */
async function personTransactions(userId: string): Promise<TransactionItem[]> {
  return listTransactions(userId, { limit: LOOKBACK });
}

function describe(item: TransactionItem) {
  return {
    ref: item.id,
    at: lagosText(new Date(item.at)),
    what: LABEL[item.kind] ?? item.kind,
    direction: item.direction,
    amountKobo: item.amountKobo,
    // A payment's label is the other person; other kinds' labels are just the kind.
    with: item.kind === "settlement" ? item.label : null,
    ...(item.feeKobo ? { feeKobo: item.feeKobo } : {}),
    status: item.status === "settled" ? "done" : item.status,
  };
}

export const listTransactionsTool: Tool<z.infer<typeof listArgs>> = {
  name: "list_transactions",
  description: "The person's latest money movements, newest first, each with a ref.",
  parameters: {
    type: "object",
    properties: {
      limit: { type: "integer", minimum: 1, maximum: 10 },
      kind: { type: "string", enum: ["all", "payments", "topups", "payouts"] },
    },
    required: ["limit", "kind"],
    additionalProperties: false,
  },
  args: listArgs,
  async run(userId, { limit, kind }) {
    const wanted = KINDS[kind];
    const rows = (await personTransactions(userId))
      .filter((r) => !wanted || wanted.includes(r.kind))
      .slice(0, limit);
    const user = await getUser(userId);
    return {
      items: rows.map(describe),
      // Payments a vendor's phone holds but hasn't uploaded aren't in the list yet.
      waitingToSync: user?.role === "vendor" ? await getPendingSyncCount(userId) : null,
    };
  },
};

// explain_transaction ---------------------------------------------------------------------

const explainArgs = z.object({ ref: z.string().min(1).max(64) }).strict();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REASON: Record<string, string> = {
  topup: "Money that came in through the person's Kobo account number. It's in the wallet.",
  allowance_issue: "Moved from the wallet onto the phone as offline money, to pay without data.",
  allowance_release: "Unused offline money that went back to the wallet.",
  settlement:
    "An offline payment that has reached Kobo. The vendor has the money, less the 0.5% fee.",
  settlement_conflict:
    "The same offline money was used for two payments. Both vendors were paid; the account is paused while a person checks.",
  fraud_cover: "Kobo covered a payment made twice with the same offline money.",
  payout: "A cash-out to the person's bank.",
  payout_failed: "A cash-out the bank didn't accept. The money came back to the wallet.",
};

export const explainTransactionTool: Tool<z.infer<typeof explainArgs>> = {
  name: "explain_transaction",
  description: "Status and a plain reason for one item from list_transactions, by its ref.",
  parameters: {
    type: "object",
    properties: { ref: { type: "string", description: "a ref from list_transactions" } },
    required: ["ref"],
    additionalProperties: false,
  },
  args: explainArgs,
  async run(userId, { ref }) {
    const row = UUID.test(ref)
      ? (await personTransactions(userId)).find((r) => r.id === ref)
      : undefined;
    if (!row) {
      const user = await getUser(userId);
      return {
        found: false,
        reason:
          "Kobo hasn't received it yet. An offline payment shows up when the payer's or the vendor's phone next has data.",
        waitingToSync: user?.role === "vendor" ? await getPendingSyncCount(userId) : null,
      };
    }
    return { found: true, ...describe(row), reason: REASON[row.kind] ?? "Done." };
  },
};

// get_payout_status -----------------------------------------------------------------------

const payoutArgs = z.object({ payoutId: z.string().max(64) }).strict();

export const getPayoutStatusTool: Tool<z.infer<typeof payoutArgs>> = {
  name: "get_payout_status",
  description: "Where a cash-out is. Empty payoutId means the latest one.",
  parameters: {
    type: "object",
    properties: { payoutId: { type: "string", description: "empty for the latest" } },
    required: ["payoutId"],
    additionalProperties: false,
  },
  args: payoutArgs,
  async run(userId, { payoutId }) {
    // Imported when used: payouts imports the bot, which imports this module.
    const { getPayout } = await import("../../payouts");
    const payout = payoutId.trim()
      ? await getPayout(userId, payoutId.trim())
      : ((await getPayout(userId))[0] ?? null);
    if (!payout) {
      return {
        payout: null,
        note: payoutId.trim() ? "No cash-out with that id." : "No cash-outs yet.",
      };
    }
    return {
      payout: {
        id: payout.id,
        status: payout.status,
        amountKobo: payout.amountKobo,
        bank: `${payout.bankName} ••${payout.accountNumberLast4}`,
        at: lagosText(new Date(payout.createdAt)),
      },
      note: PAYOUT_NOTE[payout.status],
      // Worded for the person, with the amount: the model tends to repeat this line as it is.
      sayNext: `Your ${formatKobo(payout.amountKobo)} cash-out to ${payout.bankName} ••${payout.accountNumberLast4}: ${PAYOUT_NOTE[payout.status]}`,
    };
  },
};

const PAYOUT_NOTE: Record<string, string> = {
  pending: "Sent to the bank; it usually lands within minutes.",
  succeeded: "Paid into the bank account.",
  failed: "The bank didn't accept it. The money is back in the Kobo wallet.",
};

// draft_payout ----------------------------------------------------------------------------

const draftArgs = z.object({ amountKobo: z.number().int().positive() }).strict();

export const draftPayoutTool: Tool<z.infer<typeof draftArgs>> = {
  name: "draft_payout",
  description:
    "Prepare a cash-out to the person's saved bank (any other account is impossible). amountKobo is kobo: ₦13,000 is 1300000. For 'all my money', call get_balances and use walletKobo. Only after drafted: true do Confirm / Cancel buttons appear; never mention buttons otherwise.",
  parameters: {
    type: "object",
    properties: {
      amountKobo: { type: "integer", description: "kobo = naira × 100: ₦5,000 is 500000" },
    },
    required: ["amountKobo"],
    additionalProperties: false,
  },
  args: draftArgs,
  async run(userId, { amountKobo }, turn) {
    try {
      const draft = await createPayoutDraft(userId, amountKobo);
      turn.drafts.push(draft);
      return {
        drafted: true,
        amountKobo,
        summary: draft.summary,
        // Worded for the person: the model tends to repeat this line as it is.
        sayNext: "Tap Confirm below to send it, or Cancel to stop.",
      };
    } catch (err) {
      if (err instanceof ApiError && err.code === "forbidden") {
        return { drafted: false, error: "vendors_only", sayNext: text.cashoutVendorsOnly };
      }
      if (err instanceof ApiError) {
        // The asked amount and the wallet in ₦ let the model see a naira/kobo slip and retry.
        const { walletKobo } = await getBalances(userId);
        const { minKobo, maxKobo } = payoutLimits();
        return {
          drafted: false,
          error: err.code,
          message: err.message,
          askedKobo: amountKobo,
          walletKobo,
          minimumKobo: minKobo,
          ...(maxKobo === null ? {} : { maximumKobo: maxKobo }),
        };
      }
      throw err;
    }
  },
};

export const ASSISTANT_TOOLS = [
  getBalancesTool,
  getSalesSummaryTool,
  listTransactionsTool,
  explainTransactionTool,
  getPayoutStatusTool,
  draftPayoutTool,
] as const;
