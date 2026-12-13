// Public contract for the AI layer (AI_LAYER.md §3). Other modules import only from this file.
export { AiError, chat, chatModel, fraudModel } from "./client";
export type {
  AiErrorCode,
  ChatInput,
  ChatMessage,
  ChatResult,
  JsonSchemaFormat,
  ToolDef,
} from "./client";
