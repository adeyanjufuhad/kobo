# 0002: Telegram for chat, Claude Haiku 5.5 for the agents

**Date:** 8 December 2026. **Decided by:** the team.

## Decision

The assistant runs as a Telegram bot. The agents use Claude Haiku 5.5 with a short, fixed tool list in a loop we host. The model never moves money.

## Why

- **Telegram** is free, a bot is live in five minutes, and it needs no business verification. WhatsApp's Business API needs approval and costs per conversation; we can add it after the hackathon.
- **Haiku 5.5** is the cheapest current Claude model and fast enough for chat. Our tasks are short: read a balance, explain a payment, write a fraud summary.
- **Our own loop** keeps every call in our logs with its cost, keeps the user id out of the model's hands, and lets us cap tool rounds.
