// The grammY bot and its middleware order (TASK-02 §5): private chats only → load the linked
// user → linking → unlinked chats get instructions → frozen users get the frozen reply →
// commands → buttons → free text.
import { Bot } from "grammy";
import type { BotFullInfo } from "grammy/types";
import { env } from "../../lib/env";
import { ApiError } from "../../lib/errors";
import { answerFreeText } from "../ai";
import { getUserByTelegramChat } from "../auth";
import {
  askCommand,
  balanceCommand,
  cashoutCommand,
  helpCommand,
  keyboard,
  linkCommand,
  menuCommand,
  offerDraft,
  todayCommand,
  unlinkCommand,
  type BotContext,
} from "./commands";
import { cancelDraft, confirmDraft, draftButtons } from "./drafts";
import { parseNairaAmount, text } from "./format";
import { isThrottled } from "./linking";
import { ERROR_CODES } from "@kobo/shared/errors";

/** Commands a frozen user can still use. */
const FROZEN_ALLOWED = new Set(["/help", "/balance"]);

/** Shortcut buttons a frozen user can still tap. */
const FROZEN_ALLOWED_CALLBACKS = new Set(["m:help", "m:balance"]);

function commandOf(ctx: BotContext): string | undefined {
  const first = ctx.message?.text?.split(/\s/)[0];
  return first?.startsWith("/") ? first.split("@")[0]!.toLowerCase() : undefined;
}

export function createBot(token: string, botInfo?: BotFullInfo): Bot<BotContext> {
  const bot = new Bot<BotContext>(token, {
    ...(botInfo ? { botInfo } : {}),
    client: {
      // grammY's default on Node is node-fetch with keep-alive sockets, which hung every call
      // on Vercel (link-code timed out at 300 s). Node's own fetch works there, as it does for
      // Groq; and no Telegram call may hold a request for more than 15 s.
      fetch: globalThis.fetch as never,
      baseFetchConfig: {},
      timeoutSeconds: 15,
    },
  });
  const pm = bot.chatType("private");

  pm.use(async (ctx, next) => {
    ctx.kobo = { user: await getUserByTelegramChat(ctx.chat.id) };
    await next();
  });

  pm.command(["start", "link"], linkCommand);

  // Unlinked chats only ever get the linking instructions (AI_LAYER.md §4.1).
  pm.use(async (ctx, next) => {
    if (ctx.kobo.user) return next();
    if (ctx.callbackQuery) await ctx.answerCallbackQuery();
    if (!isThrottled(ctx.chat.id)) await ctx.reply(text.instructions);
  });

  pm.use(async (ctx, next) => {
    if (!ctx.kobo.user!.frozen) return next();
    const command = commandOf(ctx);
    if (command && FROZEN_ALLOWED.has(command)) return next();
    const data = ctx.callbackQuery?.data;
    if (data && FROZEN_ALLOWED_CALLBACKS.has(data)) return next();
    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery({ text: text.frozen, show_alert: true });
      return;
    }
    await ctx.reply(text.frozen);
  });

  pm.command("menu", menuCommand);
  pm.command("help", helpCommand);
  pm.command("balance", balanceCommand);
  pm.command("today", todayCommand);
  pm.command("cashout", cashoutCommand);
  pm.command("unlink", unlinkCommand);

  pm.callbackQuery("m:balance", async (ctx) => {
    await ctx.answerCallbackQuery();
    await balanceCommand(ctx);
  });

  pm.callbackQuery("m:today", async (ctx) => {
    await ctx.answerCallbackQuery();
    await todayCommand(ctx);
  });

  pm.callbackQuery("m:cashout", async (ctx) => {
    await ctx.answerCallbackQuery();
    // Call offerDraft directly: in a callback, ctx.match is the button data, not an amount.
    await offerDraft(ctx, null);
  });

  pm.callbackQuery("m:ask", async (ctx) => {
    await ctx.answerCallbackQuery();
    await askCommand(ctx);
  });

  pm.callbackQuery("m:help", async (ctx) => {
    await ctx.answerCallbackQuery();
    await helpCommand(ctx);
  });

  pm.callbackQuery(/^pd:c:(.+)$/, async (ctx) => {
    const outcome = await confirmDraft(ctx.match[1]!, ctx.kobo.user!.id);
    if (outcome.kind === "not_yours") {
      await ctx.answerCallbackQuery({ text: text.notYours });
      return;
    }
    await ctx.answerCallbackQuery();
    if (outcome.kind === "expired") return void (await ctx.editMessageText(text.draftExpired));
    if (outcome.kind === "cancelled") return void (await ctx.editMessageText(text.draftCancelled));
    const { result } = outcome;
    if (!result.ok) {
      await ctx.editMessageText(result.message ?? ERROR_CODES[result.code]);
      return;
    }
    const p = result.payout;
    await ctx.editMessageText(
      p.status === "failed"
        ? text.payoutFailed
        : p.status === "succeeded"
          ? text.payoutDone(p.amountKobo, p.bankName, p.accountNumberLast4)
          : text.payoutSent(p.amountKobo, p.bankName, p.accountNumberLast4),
    );
  });

  pm.callbackQuery(/^pd:x:(.+)$/, async (ctx) => {
    const outcome = await cancelDraft(ctx.match[1]!, ctx.kobo.user!.id);
    if (outcome === "not_yours") {
      await ctx.answerCallbackQuery({ text: text.notYours });
      return;
    }
    await ctx.answerCallbackQuery();
    if (outcome === "cancelled") await ctx.editMessageText(text.draftCancelled);
  });

  pm.callbackQuery("pd:a", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply(text.amountPrompt, {
      reply_markup: { force_reply: true, input_field_placeholder: "5000" },
    });
  });

  pm.on("callback_query:data", (ctx) => ctx.answerCallbackQuery());

  pm.on("message:text", async (ctx) => {
    const replyTo = ctx.message.reply_to_message;
    if (replyTo?.from?.id === ctx.me.id && replyTo.text === text.amountPrompt) {
      const amount = parseNairaAmount(ctx.message.text);
      if (amount === null) {
        await ctx.reply(text.amountBad);
        return;
      }
      await offerDraft(ctx, amount);
      return;
    }
    // The assistant (AI_LAYER.md §4.3). Frozen users never get here (the middleware above).
    await ctx.replyWithChatAction("typing").catch(() => undefined);
    const reply = await answerFreeText(ctx.kobo.user!, ctx.chat.id, ctx.message.text);
    const draft = reply.drafts.at(-1);
    await ctx.reply(
      reply.text,
      draft ? { reply_markup: keyboard(draftButtons(draft.draftId)) } : undefined,
    );
  });

  return bot;
}

let current: Bot<BotContext> | undefined;

/** The app's bot, made from TELEGRAM_BOT_TOKEN on first use. */
export function getBot(): Bot<BotContext> {
  if (current) return current;
  const token = process.env.TELEGRAM_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error("[bot] TELEGRAM_BOT_TOKEN is not set");
    throw new ApiError("unavailable", 503);
  }
  current = createBot(token);
  return current;
}

/** The bot after `getMe` (needed for its username and for handling updates). */
export async function readyBot(): Promise<Bot<BotContext>> {
  const bot = getBot();
  if (!bot.isInited()) await bot.init();
  return bot;
}

/** Tests swap in a bot whose API calls are recorded instead of sent (TEST-2). */
export function setBotForTests(bot: Bot<BotContext> | undefined): void {
  current = bot;
}
