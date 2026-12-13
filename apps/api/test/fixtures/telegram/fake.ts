// A bot whose Telegram API calls are recorded instead of sent (TEST-2, TESTING.md §4), and
// updates built from the JSON fixtures next to this file.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BotFullInfo, Update } from "grammy/types";
import { createBot } from "../../../src/modules/bot/bot";

const here = path.dirname(fileURLToPath(import.meta.url));
const load = <T>(name: string): T => JSON.parse(readFileSync(path.join(here, name), "utf8")) as T;

export const BOT_INFO = load<BotFullInfo>("me.json");

export interface ApiCall {
  method: string;
  payload: Record<string, unknown>;
}

export function fakeBot(opts: { fail?: boolean } = {}) {
  const calls: ApiCall[] = [];
  const bot = createBot("123456:test-token", BOT_INFO);
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    if (opts.fail) throw new Error("telegram is down (test)");
    const p = payload as { chat_id?: number; text?: string };
    const result =
      method === "sendMessage"
        ? {
            message_id: calls.length + 100,
            date: 0,
            chat: { id: p.chat_id, type: "private", first_name: "Tolu" },
            text: p.text,
          }
        : true;
    return { ok: true, result } as never;
  });
  const sent = () => calls.filter((c) => c.method === "sendMessage");
  return {
    bot,
    calls,
    /** Texts of every sendMessage, in order. */
    replies: () => sent().map((c) => String(c.payload.text)),
    lastReply: () => String(sent().at(-1)?.payload.text ?? ""),
    /** Texts of every editMessageText. */
    edits: () =>
      calls.filter((c) => c.method === "editMessageText").map((c) => String(c.payload.text)),
    /** Callback answers' texts (empty string for a silent answer). */
    answers: () =>
      calls
        .filter((c) => c.method === "answerCallbackQuery")
        .map((c) => String(c.payload.text ?? "")),
    /** The inline buttons' callback data of the last sendMessage. */
    lastButtons: (): string[] => {
      const markup = sent().at(-1)?.payload.reply_markup as
        { inline_keyboard?: { callback_data: string }[][] } | undefined;
      return (markup?.inline_keyboard ?? []).flat().map((b) => b.callback_data);
    },
  };
}

let updateId = 1000;

/** A private-chat text message; a leading /command gets its bot_command entity. */
export function textUpdate(
  chatId: number,
  text: string,
  extra: { replyTo?: { text: string; fromBot: boolean } } = {},
): Update {
  const u = load<Update & { message: Record<string, unknown> }>("message.json");
  u.update_id = ++updateId;
  const message = u.message as Record<string, unknown> & {
    chat: { id: number };
    from: { id: number };
  };
  message.message_id = updateId;
  message.chat.id = chatId;
  message.from.id = chatId;
  message.text = text;
  const command = /^\/[a-z_]+(@\w+)?/i.exec(text);
  if (command) message.entities = [{ type: "bot_command", offset: 0, length: command[0].length }];
  if (extra.replyTo) {
    message.reply_to_message = {
      message_id: updateId - 1,
      date: 0,
      chat: { id: chatId, type: "private", first_name: "Tolu" },
      from: extra.replyTo.fromBot
        ? { id: BOT_INFO.id, is_bot: true, first_name: BOT_INFO.first_name }
        : { id: chatId, is_bot: false, first_name: "Tolu" },
      text: extra.replyTo.text,
    };
  }
  return u;
}

/** A button tap in a private chat. */
export function callbackUpdate(chatId: number, data: string): Update {
  const u = load<Update & { callback_query: Record<string, unknown> }>("callback.json");
  u.update_id = ++updateId;
  const q = u.callback_query as Record<string, unknown> & {
    from: { id: number };
    message: { chat: { id: number } };
  };
  q.id = String(updateId);
  q.from.id = chatId;
  q.message.chat.id = chatId;
  q.data = data;
  return u;
}

/** A chat id no other test uses. */
export function newChatId(): number {
  return 700_000_000 + Math.floor(Math.random() * 100_000_000);
}
