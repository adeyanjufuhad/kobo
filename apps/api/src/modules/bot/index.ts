// Public contract for the bot (TASK-02 §3). Other modules import only from this file.
import { getTelegramChatId } from "./data";
import { keyboard } from "./commands";
import { getBot } from "./bot";

export { createPayoutDraft, draftButtons } from "./drafts";
export { botRoutes } from "./routes";

/** Sends a message to a user's linked chat. Never throws (fraud and nudges call it after work). */
export async function sendTelegram(
  userId: string,
  text: string,
  opts?: { buttons?: { text: string; data: string }[][] },
): Promise<"sent" | "not_linked" | "failed"> {
  try {
    const chatId = await getTelegramChatId(userId);
    if (chatId === null) return "not_linked";
    await getBot().api.sendMessage(
      chatId,
      text,
      opts?.buttons ? { reply_markup: keyboard(opts.buttons) } : undefined,
    );
    return "sent";
  } catch (err) {
    console.error(
      `[bot] sendTelegram to ${userId} failed`,
      err instanceof Error ? err.message : err,
    );
    return "failed";
  }
}
