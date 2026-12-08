# 0002: Telegram for chat, Groq's free tier for the agents

**Date:** 8 December 2026. **Decided by:** the team.

## Decision

The assistant runs as a Telegram bot. The agents use open models on Groq's free tier: `openai/gpt-oss-20b` for chat and `openai/gpt-oss-120b` for fraud write-ups. We host a short tool loop ourselves. The model never moves money.

## Why

- **Cost:** Groq's free tier costs us nothing this week. A paid API would come out of our pockets.
- **Telegram** is free, a bot is live in five minutes, and it needs no business verification. WhatsApp's Business API needs approval and costs per conversation; we can add it after the hackathon.
- **gpt-oss on Groq** supports tool calling and strict JSON-schema output and is very fast. Our tasks are short: read a balance, explain a payment, write a fraud summary.
- **Our own loop** keeps every call in our logs, keeps the user id out of the model's hands, and caps tool rounds.

## Trade-offs we accept

- **Rate limits** are 30 requests a minute and 8,000 tokens a minute per model, shared by the whole team. We design around them: commands skip the model, requests stay small, there's a fallback model and a polite busy message. Fine for the demo and a pilot, not for all of OAU.
- **No parallel tool calls** on gpt-oss, so tools run one per round.
- **Provider switch later** is one file (`apps/api/src/modules/ai/client.ts`).

## Rejected

- **Anthropic API:** better models, but it costs money and we have no budget.
