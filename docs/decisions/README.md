# Decisions

Short records of choices that are expensive to undo. One file each, numbered, never deleted: if we change our minds, write a new record that replaces the old one and mark the old one **Replaced by 00NN**.

| # | Decision | Status |
|---|---|---|
| [0001](0001-offline-signed-tokens.md) | Offline payments use issuer-signed allowances and device-signed tokens | Accepted |
| [0002](0002-telegram-and-groq.md) | The assistant lives in Telegram and runs on the Groq free tier | Accepted |
| [0003](0003-nextjs-web.md) | The web app is Next.js with a static client wallet | Accepted |
| [0004](0004-design-method.md) | We design the Lumo way: rules, tokens and one brief per section | Accepted |

## Template

```md
# 00NN. Title

**Date:** YYYY-MM-DD · **Status:** Accepted · **Decided by:** Name

## Context
What forced a choice.

## Decision
What we chose, in one or two sentences.

## Why
The reasons, and the options we turned down.

## What it costs us
The downsides we accept.
```
