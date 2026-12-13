// AI_LAYER.md §3.1: the only code that talks to Groq. Groq's API is OpenAI-compatible, so this
// uses fetch rather than groq-sdk (one less dependency; switching provider stays a change to
// this file only). Every attempt writes one ai_calls row (AI-6).
import { getDb } from "../../db/client";
import { env } from "../../lib/env";
import { aiCalls } from "./schema";

const BASE_URL = "https://api.groq.com/openai/v1";
const TIMEOUT_MS = 20_000;

export const chatModel = () => env.AI_MODEL_CHAT ?? "openai/gpt-oss-20b";
export const fraudModel = () => env.AI_MODEL_FRAUD ?? "openai/gpt-oss-120b";

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

/** Strict structured output (fraud only; Groq doesn't allow it together with tools). */
export interface JsonSchemaFormat {
  name: string;
  schema: Record<string, unknown>;
}

export interface ChatInput {
  route: "assistant" | "fraud";
  userId: string | null;
  /** Defaults by route. */
  model?: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  responseFormat?: JsonSchemaFormat;
  maxCompletionTokens: number;
  temperature: number;
  /** gpt-oss thinks before answering, inside max_completion_tokens. Default "low". */
  reasoningEffort?: "low" | "medium" | "high";
}

export interface ChatResult {
  message: { role: "assistant"; content: string | null; tool_calls?: ToolCall[] };
  model: string;
  usage: { promptTokens: number; completionTokens: number };
}

export type AiErrorCode = "rate_limited" | "unavailable" | "not_configured";

export class AiError extends Error {
  constructor(
    public code: AiErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "AiError";
  }
}

interface Completion {
  choices?: { message?: ChatResult["message"] }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

const intHeader = (res: Response, name: string): number | null => {
  const v = Number(res.headers.get(name));
  return res.headers.has(name) && Number.isFinite(v) ? Math.trunc(v) : null;
};

async function logCall(row: typeof aiCalls.$inferInsert): Promise<void> {
  try {
    await getDb().insert(aiCalls).values(row);
  } catch (err) {
    console.error("[ai] couldn't log the call", err instanceof Error ? err.message : err);
  }
}

async function attempt(input: ChatInput, model: string): Promise<ChatResult> {
  const key = process.env.GROQ_API_KEY || env.GROQ_API_KEY;
  if (!key) throw new AiError("not_configured", "GROQ_API_KEY is not set");

  const body: Record<string, unknown> = {
    model,
    messages: input.messages,
    max_completion_tokens: input.maxCompletionTokens,
    temperature: input.temperature,
    reasoning_effort: input.reasoningEffort ?? "low",
  };
  if (input.tools?.length) {
    body.tools = input.tools;
    body.tool_choice = "auto";
    body.parallel_tool_calls = false;
  }
  if (input.responseFormat) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: input.responseFormat.name,
        strict: true,
        schema: input.responseFormat.schema,
      },
    };
  }

  const started = Date.now();
  const base = { userId: input.userId, route: input.route, model };
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    await logCall({ ...base, status: "error", latencyMs: Date.now() - started });
    throw new AiError("unavailable", err instanceof Error ? err.message : String(err));
  }
  const latencyMs = Date.now() - started;
  const remainingTokensPerMin = intHeader(res, "x-ratelimit-remaining-tokens");

  if (res.status === 429) {
    console.warn(`[ai] ${model} rate limited; retry-after ${res.headers.get("retry-after")}`);
    await logCall({ ...base, status: "rate_limited", remainingTokensPerMin, latencyMs });
    throw new AiError("rate_limited");
  }
  if (!res.ok) {
    // The body can echo the prompt, so only the status goes to the log (SEC-2).
    await logCall({ ...base, status: "error", remainingTokensPerMin, latencyMs });
    throw new AiError("unavailable", `Groq answered ${res.status}`);
  }

  const json = (await res.json().catch(() => ({}))) as Completion;
  const message = json.choices?.[0]?.message;
  const usage = {
    promptTokens: json.usage?.prompt_tokens ?? 0,
    completionTokens: json.usage?.completion_tokens ?? 0,
  };
  await logCall({
    ...base,
    status: message ? "ok" : "error",
    promptTokens: usage.promptTokens,
    completionTokens: usage.completionTokens,
    remainingTokensPerMin,
    latencyMs,
  });
  if (!message) throw new AiError("unavailable", "Groq answered without a message");
  // Only what can be sent back next round: gpt-oss also returns its `reasoning`, which stays here.
  const reply: ChatResult["message"] = { role: "assistant", content: message.content ?? null };
  if (message.tool_calls?.length) reply.tool_calls = message.tool_calls;
  return { message: reply, model, usage };
}

/**
 * One chat completion. On 429 from the chat model, retries once on the fraud model (separate
 * per-model limit); otherwise throws AiError("rate_limited"). Network errors and 5xx throw
 * AiError("unavailable"); there are no other retries.
 */
export async function chat(input: ChatInput): Promise<ChatResult> {
  const model = input.model ?? (input.route === "fraud" ? fraudModel() : chatModel());
  try {
    return await attempt(input, model);
  } catch (err) {
    if (err instanceof AiError && err.code === "rate_limited" && model === chatModel()) {
      return attempt(input, fraudModel());
    }
    throw err;
  }
}
