// Public contract for the AI layer (AI_LAYER.md §3). Other modules import only from this file.
export { answerFreeText, REPLIES } from "./assistant";
export { AiError, chat, chatModel, fraudModel } from "./client";
export type {
  AiErrorCode,
  ChatInput,
  ChatMessage,
  ChatResult,
  JsonSchemaFormat,
  ToolDef,
} from "./client";
export { FALLBACK_TEXT, runAgent } from "./loop";
export type { AgentReply, PayoutDraft, Tool } from "./loop";
