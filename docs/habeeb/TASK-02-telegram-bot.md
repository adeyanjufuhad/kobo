# TASK-02: Telegram bot, linking and commands

**For:** Habeeb · **Branch:** `habeeb/task-02-telegram-bot` · **Day:** Thu 10 · **Depends on:** David TASK-01 (auth), TASK-02 (ledger; mock `getBalances` until merged)

## Read first

- [AI_LAYER.md](../AI_LAYER.md) §1 and §3 ("Linking" and "Commands")
- [ARCHITECTURE.md](../ARCHITECTURE.md) §4 "AI and admin"

## Goal

A user links their Kobo account to Telegram and can use `/balance`, `/today`, `/cashout`, `/help`. No model yet.

## Build

```
apps/api/src/modules/bot/
  routes.ts      POST /v1/bot/link-code (auth), POST /v1/bot/telegram (checks X-Telegram-Bot-Api-Secret-Token)
  bot.ts         grammY bot in webhook mode; command handlers; callback handler for Confirm/Cancel
  format.ts      formatKobo, short message templates
  setup.ts       script: setWebhook to {API_URL}/v1/bot/telegram with TELEGRAM_WEBHOOK_SECRET
apps/api/src/db/schema.ts   bot_links
apps/api/test/bot.test.ts   handlers tested with fake updates
```

## Steps

1. `POST /v1/bot/link-code`: 6-digit code, 10-minute expiry, one active code per user.
2. `/link 123456` stores `users.telegram_chat_id`. Unlinked chats get only the link instructions.
3. `/balance` → `getBalances`. `/today` → `getVendorSummary` for vendors (mock until David TASK-04), today's spending for students.
4. `/cashout` (vendors): show balance and a **Confirm ₦X** / **Cancel** inline keyboard. Confirm calls David's `requestPayout(userId, amount)` directly (mock until David TASK-05). The callback data carries a short-lived draft id stored server-side, not the amount.
5. Leave a `handleFreeText(user, text)` stub that replies "coming soon". TASK-03 fills it in.

## Done when

- [ ] Link flow works end to end with the real bot on the preview URL
- [ ] `/balance` shows real balances after David's TASK-02
- [ ] Confirm can't be replayed: pressing it twice makes one payout (test)
- [ ] A forged webhook without the secret header gets `401` (test)
- [ ] `pnpm typecheck && pnpm test` pass
