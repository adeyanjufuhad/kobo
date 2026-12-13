// The fixed commands (AI_LAYER.md §4.2). None of them calls the model (AI-3); every number comes
// from a module contract or a marked adapter in data.ts.
import type { User } from "@kobo/shared/api";
import { ERROR_CODES } from "@kobo/shared/errors";
import { InlineKeyboard, type Context } from "grammy";
import { ApiError } from "../../lib/errors";
import { openAllowanceSummary } from "../allowances";
import { getBankDetails } from "../auth";
import { getBalances } from "../ledger";
import { getVendorSummary, lagosToday } from "../settlement";
import { getPendingSyncCount, getStudentToday, listPendingPayouts } from "./data";
import { createPayoutDraft, draftButtons, MIN_PAYOUT_KOBO } from "./drafts";
import { parseNairaAmount, text } from "./format";
import { isThrottled, linkChat, unlinkUser } from "./linking";

export interface KoboFlavor {
  kobo: { user: User | null };
}
export type BotContext = Context & KoboFlavor;

export function keyboard(rows: { text: string; data: string }[][]): InlineKeyboard {
  return InlineKeyboard.from(
    rows.map((row) => row.map((b) => InlineKeyboard.text(b.text, b.data))),
  );
}

/** `/start [code]` and `/link [code]`, for linked and unlinked chats alike. */
export async function linkCommand(ctx: BotContext): Promise<void> {
  const chatId = ctx.chat!.id;
  const code = (typeof ctx.match === "string" ? ctx.match : "").trim();
  const isStart = ctx.message?.text?.startsWith("/start") ?? false;
  if (!code) {
    if (ctx.kobo.user) {
      await ctx.reply(isStart ? text.help(ctx.kobo.user.role) : text.linkHow);
    } else if (!isThrottled(chatId)) {
      await ctx.reply(text.instructions);
    }
    return;
  }
  if (isThrottled(chatId)) return;
  const user = await linkChat(chatId, code);
  if (!user) {
    await ctx.reply(text.badCode);
    return;
  }
  ctx.kobo.user = user;
  await ctx.reply(text.linked(user.name));
}

export async function helpCommand(ctx: BotContext): Promise<void> {
  await ctx.reply(text.help(ctx.kobo.user!.role));
}

export async function unlinkCommand(ctx: BotContext): Promise<void> {
  await unlinkUser(ctx.kobo.user!.id);
  await ctx.reply(text.unlinked);
}

export async function balanceCommand(ctx: BotContext): Promise<void> {
  const userId = ctx.kobo.user!.id;
  const [balances, open, pending] = await Promise.all([
    getBalances(userId),
    openAllowanceSummary(userId),
    listPendingPayouts(userId),
  ]);
  const expiries = open.map((a) => Date.parse(a.expiresAt)).sort((a, b) => a - b);
  await ctx.reply(
    text.balance({
      walletKobo: balances.walletKobo,
      offlineKobo: balances.offlineReservedKobo,
      offlineUntil: expiries[0] === undefined ? null : new Date(expiries[0]),
      pendingPayoutsKobo: pending.reduce((n, p) => n + p.amountKobo, 0),
    }),
  );
}

export async function todayCommand(ctx: BotContext): Promise<void> {
  const user = ctx.kobo.user!;
  if (user.role === "vendor") {
    const [summary, pending] = await Promise.all([
      getVendorSummary(user.id, lagosToday()),
      getPendingSyncCount(user.id),
    ]);
    await ctx.reply(text.vendorToday(summary, pending));
    return;
  }
  await ctx.reply(text.studentToday(await getStudentToday(user.id)));
}

/** `/cashout` (the whole wallet) or `/cashout 5000`. */
export async function cashoutCommand(ctx: BotContext): Promise<void> {
  const arg = (typeof ctx.match === "string" ? ctx.match : "").trim();
  if (arg) {
    const amount = parseNairaAmount(arg);
    if (amount === null) {
      await ctx.reply(text.amountBad);
      return;
    }
    await offerDraft(ctx, amount);
    return;
  }
  await offerDraft(ctx, null);
}

/**
 * Makes a draft and shows it with Confirm / Cancel / Choose amount. `amountKobo` null means the
 * whole wallet. Refusals the payout would give are explained here instead.
 */
export async function offerDraft(ctx: BotContext, amountKobo: number | null): Promise<void> {
  const user = ctx.kobo.user!;
  if (user.role !== "vendor") {
    await ctx.reply(text.cashoutVendorsOnly);
    return;
  }
  const { walletKobo } = await getBalances(user.id);
  const amount = amountKobo ?? walletKobo;
  if (amount < MIN_PAYOUT_KOBO) {
    await ctx.reply(
      amountKobo === null ? text.cashoutTooLittle(walletKobo) : ERROR_CODES.payout_too_small,
    );
    return;
  }
  if (amount > walletKobo) {
    await ctx.reply(text.cashoutTooMuch(walletKobo));
    return;
  }
  if (!(await getBankDetails(user.id))) {
    await ctx.reply("Add your bank in the Kobo app first, then send /cashout again.");
    return;
  }
  try {
    const draft = await createPayoutDraft(user.id, amount);
    await ctx.reply(draft.summary, { reply_markup: keyboard(draftButtons(draft.draftId)) });
  } catch (err) {
    if (err instanceof ApiError) {
      await ctx.reply(err.message);
      return;
    }
    throw err;
  }
}
