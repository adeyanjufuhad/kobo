// TASK-03 (Habeeb) §6 tools.test.ts: every schema is strict and has no user id (AI-8); each
// tool returns its trimmed shape from real data; draft_payout makes a draft, never a payout (AI-2).
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  createUser,
  fundWallet,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import type { Tx } from "../../db/client";
import { setBankDetails } from "../auth";
import { payoutDrafts } from "../bot/schema";
import { getBalances } from "../ledger";
import { settleTokens } from "../settlement";
import type { Tool, Turn } from "./loop";
import { trim } from "./trim";
import {
  ASSISTANT_TOOLS,
  draftPayoutTool,
  explainTransactionTool,
  getPayoutStatusTool,
  getBalancesTool,
  getSalesSummaryTool,
  listTransactionsTool,
  resolveDate,
} from "./tools/assistant";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));
vi.mock("../payments/novac", async (orig) => ({
  ...(await orig<typeof import("../payments/novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));
afterAll(async () => closeTestDb());

/** What the model would see: the tool's result after trim(). */
async function use<A>(tool: Tool<A>, userId: string, args: A, turn: Turn = { drafts: [] }) {
  const parsed = tool.args.safeParse(args);
  expect(parsed.success).toBe(true);
  return trim(await tool.run(userId, args, turn)) as Record<string, unknown>;
}

async function vendorWithSales(tx: Tx) {
  const vendor = await createUser(tx, {
    role: "vendor",
    phone: uniquePhone(),
    businessName: "Mama Tolu's Buttery",
  });
  const a = await issueTestAllowance(tx);
  const first = payOffline(a.state, a.device.privateKey, vendor, 80_000);
  const second = payOffline(first.state, a.device.privateKey, vendor, 60_000);
  await settleTokens([first.token, second.token], { userId: vendor.id });
  return { vendor, payer: a.payer };
}

describe("assistant tools", () => {
  it("has exactly the six tools of AI_LAYER §4.3, all strict, none taking a user id", () => {
    expect(ASSISTANT_TOOLS.map((t) => t.name)).toEqual([
      "get_balances",
      "get_sales_summary",
      "list_transactions",
      "explain_transaction",
      "get_payout_status",
      "draft_payout",
    ]);
    for (const tool of ASSISTANT_TOOLS) {
      const p = tool.parameters as {
        properties: object;
        required: string[];
        additionalProperties: boolean;
      };
      expect(p.additionalProperties, tool.name).toBe(false);
      expect([...p.required].sort(), tool.name).toEqual(Object.keys(p.properties).sort());
      expect(JSON.stringify(p), tool.name).not.toMatch(/user_?id/i);
      expect(
        (tool.args as { safeParse(x: unknown): { success: boolean } }).safeParse({ userId: "x" })
          .success,
      ).toBe(false);
      expect(tool.description.length).toBeLessThan(300);
    }
  });

  it("resolves today and yesterday to Lagos dates in code", () => {
    const lateNightUtc = new Date("2026-12-14T23:30:00Z"); // 00:30 on the 15th in Lagos
    expect(resolveDate("today", lateNightUtc)).toBe("2026-12-15");
    expect(resolveDate("yesterday", lateNightUtc)).toBe("2026-12-14");
    expect(resolveDate("2026-12-01", lateNightUtc)).toBe("2026-12-01");
  });

  it("get_balances: wallet, offline money and when it ends, as kobo and ₦", async () => {
    await withTestTx(async (tx) => {
      const { payer } = await issueTestAllowance(tx, { fundKobo: 500_000, amountKobo: 200_000 });
      const r = await use(getBalancesTool, payer.id, {});
      expect(r).toMatchObject({
        walletKobo: 300_000,
        wallet: "₦3,000",
        offlineKobo: 200_000,
        offline: "₦2,000",
        pendingPayoutKobo: 0,
        pendingPayout: "₦0",
      });
      expect(r.offlineEnds).toMatch(/^\w{3} \d{1,2} \w{3}, \d{1,2}:\d{2} (am|pm)$/);
      expect(Object.keys(r).sort()).toEqual([
        "offline",
        "offlineEnds",
        "offlineKobo",
        "pendingPayout",
        "pendingPayoutKobo",
        "wallet",
        "walletKobo",
      ]);
    });
  });

  it("get_sales_summary: a vendor's sales, fee and take-home today", async () => {
    await withTestTx(async (tx) => {
      const { vendor } = await vendorWithSales(tx);
      const r = await use(getSalesSummaryTool, vendor.id, { date: "today", days: 1 });
      expect(r).toMatchObject({
        payments: 2,
        salesKobo: 140_000,
        sales: "₦1,400",
        fees: "₦7",
        net: "₦1,393",
      });
      const week = await use(getSalesSummaryTool, vendor.id, { date: "today", days: 7 });
      expect(week).toMatchObject({ payments: 2, net: "₦1,393" });
      expect(week.from).not.toBe(week.to);
    });
  });

  it("get_sales_summary: a student's offline spending", async () => {
    await withTestTx(async (tx) => {
      const { payer } = await vendorWithSales(tx);
      const r = await use(getSalesSummaryTool, payer.id, { date: "today", days: 1 });
      expect(r).toMatchObject({ payments: 2, spentKobo: 140_000, spent: "₦1,400" });
    });
  });

  it("list_transactions and explain_transaction: the person's own rows, with names", async () => {
    await withTestTx(async (tx) => {
      const { payer, vendor } = await vendorWithSales(tx);
      const r = await use(listTransactionsTool, payer.id, { limit: 10, kind: "payments" });
      const items = r.items as Record<string, unknown>[];
      expect(items).toHaveLength(2);
      expect(items[0]).toMatchObject({
        what: "Offline payment",
        direction: "out",
        with: "Mama Tolu's Buttery",
        status: "done",
      });
      expect(items.map((i) => i.amount).sort()).toEqual(["₦600", "₦800"]);

      const all = await use(listTransactionsTool, payer.id, { limit: 10, kind: "all" });
      expect((all.items as { what: string }[]).map((i) => i.what)).toContain(
        "Loaded offline money",
      );

      const mine = await use(listTransactionsTool, vendor.id, { limit: 1, kind: "payments" });
      expect((mine.items as unknown[]).length).toBe(1);
      expect((mine.items as { direction: string }[])[0]!.direction).toBe("in");

      const ref = String(items[0]!.ref);
      expect(await use(explainTransactionTool, payer.id, { ref })).toMatchObject({
        found: true,
        what: "Offline payment",
      });
      // Someone else's ref is as unknown as a made-up one.
      const stranger = await createUser(tx, { phone: uniquePhone() });
      expect(await use(explainTransactionTool, stranger.id, { ref })).toMatchObject({
        found: false,
      });
      expect(await use(explainTransactionTool, payer.id, { ref: "abc" })).toMatchObject({
        found: false,
      });
    });
  });

  it("get_payout_status reads the person's real cash-outs, latest first", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      expect(await use(getPayoutStatusTool, vendor.id, { payoutId: "" })).toMatchObject({
        payout: null,
        note: "No cash-outs yet.",
      });
      await fundWallet(tx, vendor.id, 200_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123451234",
        accountName: "MAMA TOLU",
      });
      const { requestPayout } = await import("../payouts");
      const made = await requestPayout(vendor.id, 60_000, crypto.randomUUID());
      const r = await use(getPayoutStatusTool, vendor.id, { payoutId: "" });
      expect(r).toMatchObject({
        payout: { id: made.id, status: "pending", bank: "GTBank ••1234", amount: "₦600" },
      });
      // Another person can't see it by id.
      const other = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      expect(await use(getPayoutStatusTool, other.id, { payoutId: made.id })).toMatchObject({
        payout: null,
      });
    });
  });

  it("draft_payout makes a draft for the saved bank and moves no money", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 2_000_000);
      await setBankDetails(
        vendor.id,
        {
          bankCode: "058",
          bankName: "GTBank",
          accountNumber: "0011223344",
          accountName: "Mama Tolu",
        },
        tx,
      );
      const turn: Turn = { drafts: [] };
      const r = await use(draftPayoutTool, vendor.id, { amountKobo: 500_000 }, turn);
      expect(r).toMatchObject({
        drafted: true,
        amount: "₦5,000",
        summary: "Cash out ₦5,000 to GTBank ••3344?",
      });
      expect(turn.drafts).toHaveLength(1);
      const [draft] = await tx
        .select()
        .from(payoutDrafts)
        .where(eq(payoutDrafts.id, turn.drafts[0]!.draftId));
      expect(draft).toMatchObject({ userId: vendor.id, amountKobo: 500_000 });
      expect((await getBalances(vendor.id)).walletKobo).toBe(2_000_000);

      const tooMuch = await use(draftPayoutTool, vendor.id, { amountKobo: 9_000_000 }, turn);
      expect(tooMuch).toMatchObject({ drafted: false, error: "insufficient_funds" });
      // Naira sent as kobo (₦13,000 as 13000): the refusal shows ₦130 against the wallet.
      const slip = await use(draftPayoutTool, vendor.id, { amountKobo: 13_000 }, turn);
      expect(slip).toMatchObject({
        drafted: false,
        error: "payout_too_small",
        asked: "₦130",
        wallet: "₦20,000",
        minimum: "₦500",
      });
      expect(turn.drafts).toHaveLength(1);
    });
  });
});
