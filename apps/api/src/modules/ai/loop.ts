// AI_LAYER.md §3.2: a short, fixed loop. The model picks from a fixed tool list, at most 4
// rounds; arguments are zod-checked; the user id comes from code, never from the model (AI-8).
import { chat, type ChatMessage, type ToolDef } from "./client";
import { trim } from "./trim";

export const FALLBACK_TEXT = "I couldn't finish that. Try /balance or /today.";
const MAX_COMPLETION_TOKENS = 512;
const TEMPERATURE = 0.3;

export interface PayoutDraft {
  draftId: string;
  summary: string;
}

/** What one turn collects besides the text: drafts the bot shows with Confirm / Cancel. */
export interface Turn {
  drafts: PayoutDraft[];
}

export interface Tool<A = unknown> {
  name: string;
  /** One line: when to use it. */
  description: string;
  /** JSON schema: every property required, additionalProperties false. */
  parameters: Record<string, unknown>;
  args: { safeParse(input: unknown): { success: true; data: A } | { success: false } };
  /** `userId` is the linked chat's user, from code (AI-8). */
  run(userId: string, args: A, turn: Turn): Promise<unknown>;
}

export interface AgentReply {
  text: string;
  drafts: PayoutDraft[];
}

export interface RunAgentInput {
  userId: string;
  system: string;
  tools: Tool<never>[] | Tool[];
  /** Earlier messages, oldest first; only the last 4 are sent. */
  history: { role: "user" | "assistant"; content: string }[];
  userMessage: string;
  maxRounds?: number;
}

const toolDef = (t: Tool<never> | Tool): ToolDef => ({
  type: "function",
  function: { name: t.name, description: t.description, parameters: t.parameters },
});

function parseArgs(raw: string): unknown {
  try {
    return raw.trim() === "" ? {} : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export async function runAgent(input: RunAgentInput): Promise<AgentReply> {
  const tools = input.tools as Tool[];
  const turn: Turn = { drafts: [] };
  const messages: ChatMessage[] = [
    { role: "system", content: input.system },
    ...input.history.slice(-4).map((m) => ({ role: m.role, content: m.content }) as ChatMessage),
    { role: "user", content: input.userMessage },
  ];

  for (let round = 0; round < (input.maxRounds ?? 4); round += 1) {
    const reply = await chat({
      route: "assistant",
      userId: input.userId,
      messages,
      tools: tools.map(toolDef),
      maxCompletionTokens: MAX_COMPLETION_TOKENS,
      temperature: TEMPERATURE,
    });
    const calls = reply.message.tool_calls ?? [];
    if (calls.length === 0) {
      const text = reply.message.content?.trim();
      return { text: text || FALLBACK_TEXT, drafts: turn.drafts };
    }
    messages.push({ role: "assistant", content: reply.message.content, tool_calls: calls });
    // One at a time: gpt-oss doesn't do parallel tool calls.
    for (const call of calls) {
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(await runTool(tools, call.function, input.userId, turn)),
      });
    }
  }
  return { text: FALLBACK_TEXT, drafts: turn.drafts };
}

async function runTool(
  tools: Tool[],
  fn: { name: string; arguments: string },
  userId: string,
  turn: Turn,
): Promise<unknown> {
  const tool = tools.find((t) => t.name === fn.name);
  if (!tool) return { error: "unknown_tool" };
  const parsed = tool.args.safeParse(parseArgs(fn.arguments));
  if (!parsed.success) return { error: "invalid_arguments" };
  try {
    return trim(await tool.run(userId, parsed.data, turn));
  } catch (err) {
    console.error(`[ai] tool ${fn.name} failed`, err instanceof Error ? err.message : err);
    return { error: "tool_failed" };
  }
}
