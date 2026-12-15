// The Telegram assistant's turn (AI_LAYER.md §4.3 to §4.7): cap check, the last 4 messages,
// the context line, one agent run, then both sides saved to chat memory. The bot calls
// answerFreeText for every free-text message from a linked, unfrozen user.
import type { User } from "@kobo/shared/api";
import { and, desc, eq, gte } from "drizzle-orm";
import { getDb } from "../../db/client";
import { chatMessages } from "../bot/schema";
import { lagosToday } from "../settlement";
import { AiError } from "./client";
import { overDailyCap } from "./limits";
import { runAgent, type AgentReply } from "./loop";
import { ASSISTANT_PROMPT, contextLine, detectLanguage } from "./prompts/assistant";
import { ASSISTANT_TOOLS } from "./tools/assistant";

const MEMORY_MS = 24 * 3_600_000;
const MAX_MESSAGE_CHARS = 1_000;

/** §4.6, word for word. */
export const REPLIES = {
  cap: "You've asked a lot today. These still work: /balance /today /cashout",
  rateLimited: "I'm a bit busy. Try again in a minute, or use /balance or /today.",
  unavailable: "I can't think right now. /balance and /today still work.",
} as const;

async function history(chatId: number, now: Date) {
  const rows = await getDb()
    .select({ role: chatMessages.role, content: chatMessages.content })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.chatId, chatId),
        gte(chatMessages.createdAt, new Date(now.getTime() - MEMORY_MS)),
      ),
    )
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(4);
  return rows.reverse();
}

export async function answerFreeText(
  user: Pick<User, "id" | "name" | "role">,
  chatId: number,
  message: string,
  now: Date = new Date(),
): Promise<AgentReply> {
  if (await overDailyCap(chatId, now)) return { text: REPLIES.cap, drafts: [] };

  const said = message.slice(0, MAX_MESSAGE_CHARS);
  const past = await history(chatId, now);
  await getDb()
    .insert(chatMessages)
    .values({ chatId, role: "user", content: said, createdAt: now });

  let reply: AgentReply;
  try {
    reply = await runAgent({
      userId: user.id,
      system: ASSISTANT_PROMPT,
      tools: [...ASSISTANT_TOOLS],
      history: past,
      userMessage: `${contextLine({
        name: user.name.split(/\s+/)[0] ?? user.name,
        role: user.role,
        today: lagosToday(now),
        replyIn: detectLanguage(said),
      })}\n${said}`,
    });
  } catch (err) {
    if (err instanceof AiError) {
      console.warn(`[ai] assistant for ${user.id}: ${err.code}`);
      return {
        text: err.code === "rate_limited" ? REPLIES.rateLimited : REPLIES.unavailable,
        drafts: [],
      };
    }
    throw err;
  }
  await getDb()
    .insert(chatMessages)
    .values({ chatId, role: "assistant", content: reply.text, createdAt: now });
  return reply;
}
