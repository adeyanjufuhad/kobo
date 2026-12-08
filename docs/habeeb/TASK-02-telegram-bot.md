# TASK-02: Telegram bot, linking and commands

**Owner:** Habeeb · **Branch:** `habeeb/task-02-telegram-bot` · **PR title:** `TASK-02: Telegram bot and linking`
**Size:** M (1 day) · **Starts after:** Habeeb TASK-01, David TASK-01 (auth contract) · **Needs (mock until merged):** David TASK-02 (balances), TASK-04 (vendor summary), TASK-05 (payouts)
**Runs in parallel with:** David TASK-02/03, Fuhad TASK-03 · **Unblocks:** Habeeb TASK-03, 04, 05

## 0. Read this first

1. [AI_LAYER.md](../AI_LAYER.md) §1, §4.1, §4.2, §4.6, §4.7.
2. RULES.md AI-1, AI-2, AI-3, SEC-4, SEC-6.
3. [API.md](../API.md) "Bot" section. [DATA_MODEL.md](../DATA_MODEL.md) §8 (`bot_links`, `payout_drafts`, `chat_messages`).
4. grammY docs: webhooks on Vercel/Hono (`webhookCallback(bot, "hono")`), inline keyboards, callback queries.

## The idea in one paragraph

Students and vendors link their Telegram to Kobo with a 6-digit code from the web app; after that the bot answers fixed commands instantly and without any model: balance, today's sales, cash-out. Cash-out is where the safety design shows: the bot only ever makes a draft and shows Confirm/Cancel buttons, and only the Confirm tap calls the payout code. This task builds the bot shell the assistant (TASK-03) and fraud messages (TASK-04) plug into.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/api/src/modules/bot/schema.ts` | `bot_links`, `payout_drafts`, `chat_messages` |
| `apps/api/src/modules/bot/bot.ts` | grammY `Bot` instance, middleware order, handlers |
| `apps/api/src/modules/bot/commands.ts` | `/start`, `/help`, `/balance`, `/today`, `/cashout`, `/link`, `/unlink` |
| `apps/api/src/modules/bot/drafts.ts` | create draft, confirm (callback), cancel, expire |
| `apps/api/src/modules/bot/linking.ts` | link codes, wrong-code throttle |
| `apps/api/src/modules/bot/format.ts` | message templates (TEXT rules; `formatKobo`) |
| `apps/api/src/modules/bot/routes.ts` | `POST /v1/bot/telegram`, `POST /v1/bot/link-code`, `DELETE /v1/bot/link`, `POST /v1/cron/cleanup` |
| `apps/api/src/modules/bot/index.ts` | `sendTelegram`, `createPayoutDraft` |
| `apps/api/src/modules/bot/dev.ts` | long-polling runner for `pnpm --filter api bot:dev` |
| `apps/api/src/modules/bot/*.test.ts`, `test/fixtures/telegram/*.json` | tests |
| `apps/api/drizzle/0006_*.sql` | generated |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c habeeb/task-02-telegram-bot
pnpm --filter api add grammy
```

`.env`: your own test bot's `TELEGRAM_BOT_TOKEN`, any `TELEGRAM_WEBHOOK_SECRET`.

## 3. Contract (`bot/index.ts`)

```ts
export function sendTelegram(userId: string, text: string,
  opts?: { buttons?: { text: string; data: string }[][] }): Promise<"sent" | "not_linked" | "failed">;  // never throws
export function createPayoutDraft(userId: string, amountKobo: number): Promise<{ draftId: string; summary: string }>;
```

`sendTelegram` is injected in tests (TESTING.md §4).

## 4. Linking

AI_LAYER.md §4.1 exactly:

1. `POST /v1/bot/link-code` (signed in): delete the user's old code, create a 6-digit code (crypto random, not `Math.random`), 10-minute expiry; return `{ code, expiresAt, botUrl }`.
2. `/start <code>` or `/link <code>`: valid → `auth.setTelegramChat(userId, chatId)`, delete code, reply "You're connected, Tolu. Try /balance." Invalid → "That code didn't work. Get a new one in the Kobo app." Throttle 5 wrong codes per chat per hour.
3. If the chat was linked to another user, unlink the old one first (one chat ↔ one user).
4. `/unlink` and `DELETE /v1/bot/link`.
5. Unlinked chats only ever get the linking instructions.

## 5. Webhook and middleware order

1. `POST /v1/bot/telegram`: compare `X-Telegram-Bot-Api-Secret-Token` with `TELEGRAM_WEBHOOK_SECRET` using `timingSafeEqual` (SEC-4); wrong → 401. Then grammY's Hono webhook callback. Always 200 after the secret check, even if a handler fails (log it).
2. Middleware: (a) load user by `chat.id` into `ctx.kobo`, (b) unlinked → linking instructions only, (c) frozen → the frozen reply for anything except `/help` and `/balance`, (d) commands, (e) callback queries, (f) free text → a placeholder "I can answer questions soon. Try /balance." (TASK-03 replaces this).
3. Private chats only; ignore groups.

## 6. Commands

AI_LAYER.md §4.2. Data comes from module contracts only: `ledger.getBalances`, `settlement.getVendorSummary`, `ledger.listTransactions`, `payouts.getPayout`. Until a module is merged, call it through a local adapter returning fixed fake data with a `TODO(D-0N)` comment.

Formatting: short lines, amounts with `formatKobo`, Lagos time, no internal words (TEXT-3). Example `/today` for a vendor:

```
Today so far
12 payments · ₦14,200
Kobo fee ₦71 · You keep ₦14,129
3 payments are waiting to sync.
```

## 7. Payout drafts (AI-1)

1. `/cashout` → `createPayoutDraft(userId, wallet)` → message "Cash out ₦14,129 to GTBank ••1234?" with buttons `Confirm` (`pd:c:<draftId>`) and `Cancel` (`pd:x:<draftId>`); plus `Choose amount` which asks for a number and makes a new draft.
2. Confirm callback: load the draft; it must belong to the tapping chat's user, be `open` and younger than 15 minutes; mark `confirmed` **then** call `payouts.requestPayout(userId, amountKobo, draftId)` (the draft id is the idempotency key, so a double tap pays once). Edit the message to the result.
3. Cancel → `cancelled`, edit message. Expired → "This cash-out expired. Send /cashout again."
4. Nothing else in the codebase calls `requestPayout` from the bot. The model (TASK-03) can only reach `createPayoutDraft`.

## 8. Cleanup cron

`POST /v1/cron/cleanup` (`cronAuth`): delete expired link codes, `chat_messages` older than 24h, mark `open` drafts older than 1h `expired`.

## 9. Tests

Build updates from JSON fixtures and run them through `bot.handleUpdate` with a fake API transformer that records outgoing calls.

| File | Cases |
|---|---|
| `linking.test.ts` | valid code links; expired code refused; 6th wrong code in an hour ignored; relinking moves the chat; unlinked chat gets instructions for any text |
| `commands.test.ts` | `/balance` student and vendor; `/today` vendor with pending count; frozen user gets frozen reply; no Groq call for any command (AI-3) |
| `drafts.test.ts` | Confirm twice → `requestPayout` called with the same key, one payout; another user's chat can't confirm; expired draft; cancel |
| `webhook.test.ts` | missing/wrong secret → 401; handler error → still 200 |

## Done means

- [ ] Linking works end to end with the web app's S17 screen on the preview deploy
- [ ] All commands reply correctly with real data (or marked fakes for unmerged modules)
- [ ] Cash-out only through the Confirm button; double tap pays once
- [ ] Production webhook set (DEPLOY.md §5) after merge
- [ ] `pnpm check` green; README status + CHANGELOG updated

## Don't

- Don't call Groq in this task.
- Don't let a callback act for any user other than the one linked to the tapping chat.
- Don't store message text beyond 24 hours.
