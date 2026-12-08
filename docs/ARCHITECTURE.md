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
| Web | Next.js (latest, App Router) + React + Tailwind | The team knows it; good for the landing page; see §7 for how the wallet stays offline |
| Offline (service worker) | Serwist (`@serwist/next`) | Maintained successor to `next-pwa`; precaches the app so it works in airplane mode |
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
| Deploy | Vercel: two projects from this repo (`apps/web`, `apps/api`), Vercel Cron | One place; web proxies `/api/*` to the API so there's no CORS |

## 3. Repo layout and ownership

```
kobo/
├── apps/
│   ├── web/                      Fuhad    Next.js: landing page + wallet PWA
│   │   ├── app/page.tsx                   landing page (/)
│   │   ├── app/app/                       the wallet (/app/...), client components only
│   │   ├── app/admin/            Habeeb   fraud cases page (/admin/fraud)
│   │   ├── app/sw.ts, app/manifest.ts     service worker (Serwist) and PWA manifest
│   │   ├── components/, lib/
│   │   └── next.config.ts                 Serwist plugin, /api rewrite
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
| local | `localhost:3000` | `localhost:8787` | Neon branch `dev-<name>` |
| preview | Vercel preview per PR | Vercel preview | Neon branch `preview` |
| production (demo) | `kobo-oau.vercel.app` (or similar) | `kobo-api.vercel.app`, reached through the web app's `/api/*` rewrite | Neon `main` |

Novac stays in **test mode** in every environment until after the hackathon.

## 7. Next.js and offline: the rules

Next.js is built for server rendering, but the wallet has to work with **no network**. These rules keep it working:

1. **The wallet is a static client app.** Every page under `app/app/` starts with `"use client"` and fetches nothing on the server. It must build as a static page (check the `next build` output shows `○ (Static)` for every `/app` route).
2. **No server features in the wallet:** no Server Components that read data, no Server Actions, no `middleware.ts` auth, no cookies-based sessions, no dynamic route segments that need the server (use query strings instead, e.g. `/app/pay/confirm?r=...`). They all fail in airplane mode.
3. **Auth lives in the browser.** The JWT is in IndexedDB and sent as a `Bearer` header by `lib/api.ts`.
4. **All data goes through the Hono API** at `/api/v1/...`. The web app has no API routes or database access of its own. `next.config.ts` rewrites `/api/:path*` to `API_URL`.
5. **Serwist precaches** the build output, fonts, icons and the issuer public key, and must **never cache** `/api/*` responses.
6. **Browser-only code** (IndexedDB, camera, `crypto.getRandomValues`, the engine's signing) runs only in client components, inside effects or event handlers, never at module top level, so the build doesn't try to run it on the server.
7. **The landing page** (`app/page.tsx`) is a normal static page and can be a Server Component.

Serwist's Next.js setup can depend on the Next.js version (for example, which bundler it supports). Follow the current Serwist docs for the version in `package.json` and note anything unusual in [DEVELOPMENT.md](DEVELOPMENT.md).
