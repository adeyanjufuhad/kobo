// The fixed commands (AI_LAYER.md §4.2). None of them calls the model (AI-3); every number comes
// from a module contract or a marked adapter in data.ts.
import type { User } from "@kobo/shared/api";
import { InlineKeyboard, type Context } from "grammy";
import type { BotCommand } from "grammy/types";
import { ApiError } from "../../lib/errors";
import { checkPayoutAmount, payoutLimits, testModeNote } from "../../lib/payout-limits";
import { openAllowanceSummary } from "../allowances";
import { getBankDetails } from "../auth";
import { getBalances } from "../ledger";
import { getVendorSummary, lagosToday } from "../settlement";
import { getPendingSyncCount, getStudentToday, listPendingPayouts } from "./data";
import { createPayoutDraft, draftButtons } from "./drafts";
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

/** Shortcut buttons shown under /menu, /help, /start and "You're connected". */
export function menuButtons(role: User["role"]): { text: string; data: string }[][] {
  return [
    [
      { text: "Balance", data: "m:balance" },
      { text: "Today", data: "m:today" },
    ],
    ...(role === "vendor" ? [[{ text: "Cash out", data: "m:cashout" }]] : []),
    [
      { text: "Ask a question", data: "m:ask" },
      { text: "Help", data: "m:help" },
    ],
  ];
}

function menuMarkup(role: User["role"]) {
  return { reply_markup: keyboard(menuButtons(role)) };
}

/** Chat-scoped command menu for vendors (default private-chat menu is set once per DEPLOY.md §5). */
export const VENDOR_COMMANDS: readonly BotCommand[] = [
  { command: "menu", description: "Show quick buttons" },
  { command: "balance", description: "Check your balance" },
  { command: "today", description: "Payments today" },
  { command: "cashout", description: "Move money to your bank" },
  { command: "help", description: "What I can do" },
  { command: "link", description: "Connect your Kobo account" },
  { command: "unlink", description: "Disconnect this chat" },
];

async function setVendorMenu(ctx: BotContext): Promise<void> {
  try {
    await ctx.api.setMyCommands(VENDOR_COMMANDS, {
      scope: { type: "chat", chat_id: ctx.chat!.id },
    });
  } catch (err) {
    console.error(
      `[bot] setMyCommands for ${ctx.kobo.user?.id ?? "unknown"} failed`,
      err instanceof Error ? err.message : err,
    );
  }
}

async function clearChatMenu(ctx: BotContext): Promise<void> {
  try {
    await ctx.api.deleteMyCommands({
      scope: { type: "chat", chat_id: ctx.chat!.id },
    });
  } catch (err) {
    console.error(
      `[bot] deleteMyCommands for ${ctx.kobo.user?.id ?? "unknown"} failed`,
      err instanceof Error ? err.message : err,
    );
  }
}

/** `/start [code]` and `/link [code]`, for linked and unlinked chats alike. */
export async function linkCommand(ctx: BotContext): Promise<void> {
  const chatId = ctx.chat!.id;
  const code = (typeof ctx.match === "string" ? ctx.match : "").trim();
  const isStart = ctx.message?.text?.startsWith("/start") ?? false;
  if (!code) {
    if (ctx.kobo.user) {
      if (isStart) {
        if (ctx.kobo.user.role === "vendor") await setVendorMenu(ctx);
        await ctx.reply(text.help(ctx.kobo.user.role), menuMarkup(ctx.kobo.user.role));
      } else {
        await ctx.reply(text.linkHow);
      }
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
  if (user.role === "vendor") {
    await setVendorMenu(ctx);
  } else {
    await clearChatMenu(ctx);
  }
  await ctx.reply(text.linked(user.name), menuMarkup(user.role));
}

export async function menuCommand(ctx: BotContext): Promise<void> {
  const user = ctx.kobo.user!;
  if (user.role === "vendor") await setVendorMenu(ctx);
  await ctx.reply(text.menu, menuMarkup(user.role));
}

export async function askCommand(ctx: BotContext): Promise<void> {
  await ctx.reply(text.ask(ctx.kobo.user!.role));
}

export async function helpCommand(ctx: BotContext): Promise<void> {
  const role = ctx.kobo.user!.role;
  await ctx.reply(text.help(role), menuMarkup(role));
}

export async function unlinkCommand(ctx: BotContext): Promise<void> {
  await unlinkUser(ctx.kobo.user!.id);
  await clearChatMenu(ctx);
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
 * whole wallet, or as much of it as one cash-out can be. Refusals the payout would give are explained here instead.
 */
export async function offerDraft(ctx: BotContext, amountKobo: number | null): Promise<void> {
  const user = ctx.kobo.user!;
  if (user.role !== "vendor") {
    await ctx.reply(text.cashoutVendorsOnly);
    return;
  }
  const { walletKobo } = await getBalances(user.id);
  const { minKobo, maxKobo } = payoutLimits();
  const amount = amountKobo ?? Math.min(walletKobo, maxKobo ?? walletKobo);
  if (amountKobo === null && amount < minKobo) {
    await ctx.reply(text.cashoutTooLittle(walletKobo, minKobo));
    return;
  }
  try {
    checkPayoutAmount(amount);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    await ctx.reply(err.message);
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
    const note = maxKobo === null ? "" : `\n${testModeNote(maxKobo)}`;
    await ctx.reply(draft.summary + note, { reply_markup: keyboard(draftButtons(draft.draftId)) });
  } catch (err) {
    if (err instanceof ApiError) {
      await ctx.reply(err.message);
      return;
    }
    throw err;
  }
}
