# Architecture

**Owner:** Fuhad. Change this doc before changing a contract in it.

## 1. The picture

```
   Student phone (PWA)                       Vendor phone (PWA)
   ┌─────────────────────┐   QR, no network  ┌─────────────────────┐
   │ wallet UI           │ ◀──── request ─── │ receive UI          │
   │ engine: sign token  │ ───── payment ──▶ │ engine: verify token│
   │ IndexedDB: keys,    │                   │ IndexedDB: received │
   │ allowance, spent log│                   │ tokens (outbox)     │
   └─────────┬───────────┘                   └──────────┬──────────┘
             │ when online                              │ when online
             ▼                                          ▼
   ┌─────────────────────────────────────────────────────────────┐
   │ API (Hono on Vercel)                                        │
   │  auth · ledger · allowances · settlement · payouts  (David) │
   │  ai · bot · fraud · nudges                        (Habeeb) │
   └───────┬───────────────────┬───────────────────┬─────────────┘
           ▼                   ▼                   ▼
     Postgres (Neon)     Novac API            Groq (gpt-oss)  
                         top-ups, webhooks,   (agent, fraud notes)
                         payouts                   ▲
                                                   │
                                     Telegram bot (vendors, students)
```

## 2. Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere, Node 22 | One language for engine, web and API |
| Monorepo | pnpm workspaces | Simple, fast |
| Web | Vite + React + Tailwind + `vite-plugin-pwa` | PWA that works fully offline after first load |
| Local storage | IndexedDB via `idb` | Keys, allowance, tokens survive reloads |
| QR | `qrcode` (show), `qr-scanner` (scan) | Small, work offline |
| Crypto | `@noble/curves` (Ed25519) | Audited, pure JS, same in browser and Node |
| Encoding | `cbor-x` + base64url | Compact tokens that fit in one QR |
| API | Hono on Vercel functions | Light, typed, deploys with one command |
| DB | Postgres on Neon + Drizzle ORM | Free tier, branches for testing |
| Validation | `zod` | Shared request/response schemas |
| Payments | Novac (test mode) | Required by the hackathon; top-ups and payouts |
| AI | Groq free tier, `openai/gpt-oss-20b` and `openai/gpt-oss-120b`, via `groq-sdk` | Free and fast; see [AI_LAYER.md](AI_LAYER.md) |
| Chat | Telegram bot via `grammY` | Free, instant setup, no approval needed |
| Tests | `vitest` | Same runner in every package |
| Deploy | Vercel (web + api), Vercel Cron | One place |

## 3. Repo layout and ownership

```
kobo/
├── apps/
│   ├── web/                      Fuhad    PWA + landing page
│   │   └── src/routes/admin/     Habeeb   fraud cases page
│   └── api/
│       └── src/modules/
│           ├── auth/             David
│           ├── ledger/           David
│           ├── payments/         David    Novac top-ups, webhooks
│           ├── allowances/       David
│           ├── settlement/       David
│           ├── payouts/          David
│           ├── ai/               Habeeb   Groq client, tools, limits
│           ├── bot/              Habeeb   Telegram webhook
│           ├── fraud/            Habeeb
│           └── nudges/           Habeeb
├── packages/
│   ├── engine/                   Fuhad    offline protocol, pure TS
│   └── shared/                   shared   zod schemas for the API contract
└── docs/
```

Infra (Vercel projects, Neon database, CI, env vars) belongs to Habeeb.

## 4. The API contract

All routes are under `/v1`, JSON, authenticated with `Authorization: Bearer <jwt>` unless marked public. Money is integer kobo. Errors are `{ "error": { "code": "snake_case", "message": "..." } }`. The zod schemas live in `packages/shared/src/api.ts`, and both sides import them.

### Accounts (David)

| Method | Path | Body → Response |
|---|---|---|
| POST | `/v1/auth/register` (public) | `{ name, phone, matric?, pin, role: "student" \| "vendor", businessName? }` → `{ token, user }` |
| POST | `/v1/auth/login` (public) | `{ phone, pin }` → `{ token, user }` |
| GET | `/v1/me` | → `{ user, balances: { walletKobo, offlineReservedKobo } }` |
| POST | `/v1/devices` | `{ devicePublicKey }` (hex) → `{ deviceId }` |
| GET | `/v1/issuer-key` (public) | → `{ publicKey }` (hex) |

### Money in (David)

| Method | Path | Body → Response |
|---|---|---|
| POST | `/v1/topups/account` | → `{ bankName, accountNumber, accountName }`, the user's Novac virtual account (created on first call) |
| POST | `/v1/webhooks/novac` (public, signature checked) | Novac event → `200` |
| GET | `/v1/transactions?limit=` | → `{ items: Transaction[] }` |

### Offline (David, using Fuhad's engine)

| Method | Path | Body → Response |
|---|---|---|
| POST | `/v1/allowances` | `{ deviceId, amountKobo }` → `{ allowance }` (base64url, signed). Moves money wallet → reserved. |
| POST | `/v1/allowances/:id/close` | `{ tokens: string[] }` (the payer's whole spent log) → `{ releasedKobo }` |
| POST | `/v1/settlements` | `{ tokens: string[] }` → `{ results: { token, status: "settled" \| "duplicate" \| "invalid" \| "double_spend", reason? }[] }` |

### Money out (David)

| Method | Path | Body → Response |
|---|---|---|
| PUT | `/v1/vendor/bank` | `{ bankCode, accountNumber }` → `{ accountName }` |
| GET | `/v1/vendor/summary?date=YYYY-MM-DD` | → `{ salesKobo, count, settledKobo, pendingKobo }` |
| POST | `/v1/payouts` | `{ amountKobo }` → `{ payout: { id, status, amountKobo } }` |
| GET | `/v1/payouts/:id` | → `{ payout }` |

### AI and admin (Habeeb)

| Method | Path | Body → Response |
|---|---|---|
| POST | `/v1/bot/link-code` | → `{ code }`, 6 digits, 10 minutes. The user sends `/link <code>` to the bot. |
| POST | `/v1/bot/telegram` (public, secret header) | Telegram update → `200` |
| GET | `/v1/admin/fraud-cases` (admin) | → `{ items: FraudCase[] }` |
| POST | `/v1/admin/fraud-cases/:id/resolve` (admin) | `{ action: "unfreeze" \| "keep_frozen", note }` → `{ case }` |
| POST | `/v1/cron/nudges` (cron secret) | → `{ sent }` |

### Internal calls between modules

Modules call each other through exported functions, never through HTTP. The ones others depend on:

| Function | Module | Used by |
|---|---|---|
| `postJournal(kind, ref, postings[])` | ledger | everything that moves money |
| `getBalances(userId)` | ledger | api, ai tools |
| `settleTokens(tokens[])` | settlement | api route, allowance close |
| `getVendorSummary(userId, date)` | settlement | api route, ai tools |
| `requestPayout(userId, amountKobo)` | payouts | api route, bot confirm button |
| `onFraudDetected(event)` | fraud | settlement calls it on `double_spend` |

## 5. Data model (overview)

David owns the tables except the AI ones. Full columns are in [PAYMENTS.md](PAYMENTS.md) §2 and [AI_LAYER.md](AI_LAYER.md) §6.

| Table | Purpose |
|---|---|
| `users` | id, name, phone, pin_hash, role, business_name, frozen_at, telegram_chat_id |
| `devices` | id, user_id, public_key |
| `accounts` | ledger accounts: one `wallet` and one `offline_reserved` per user, plus system accounts |
| `journals`, `postings` | the double-entry ledger |
| `virtual_accounts` | the user's Novac account for top-ups |
| `novac_events` | every webhook received, unique on Novac reference |
| `allowances` | issued certificates: id, user_id, device_id, amount, expires_at, closed_at, released |
| `payment_tokens` | settled tokens: (allowance_id, seq) unique, bytes, vendor_id, amount, status |
| `payouts` | vendor payouts and their Novac status |
| `ai_calls`, `fraud_cases`, `bot_links` | Habeeb's tables |

## 6. Environments

| Env | Web | API | DB |
|---|---|---|---|
| local | `localhost:5173` | `localhost:8787` | Neon branch `dev-<name>` |
| preview | Vercel preview per PR | Vercel preview | Neon branch `preview` |
| production (demo) | `kobo-oau.vercel.app` (or similar) | same project `/api` | Neon `main` |

Novac stays in **test mode** in every environment until after the hackathon.
