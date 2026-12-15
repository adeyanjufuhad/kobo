# Architecture

**Owner:** Fuhad. Change this doc before changing anything it describes.

This is the map of the whole system: the parts, who owns them, how they talk, and what happens in each main flow. The details live in the linked docs.

| For… | Read |
|---|---|
| Every endpoint, request and response | [API.md](API.md) |
| Every table and column | [DATA_MODEL.md](DATA_MODEL.md) |
| How an offline payment works | [OFFLINE_PROTOCOL.md](OFFLINE_PROTOCOL.md) |
| The ledger, Novac, settlement and payouts | [PAYMENTS.md](PAYMENTS.md) |
| The agents | [AI_LAYER.md](AI_LAYER.md) |
| Threats and how we handle them | [SECURITY.md](SECURITY.md) |
| Where it runs | [DEPLOY.md](DEPLOY.md) |

---

## 1. The picture

```
   Student phone (Next.js PWA)               Vendor phone (Next.js PWA)
   ┌─────────────────────┐   QR, no network  ┌─────────────────────┐
   │ wallet UI           │ ◀──── request ─── │ receive UI          │
   │ engine: sign token  │ ───── payment ──▶ │ engine: verify token│
   │ IndexedDB: keys,    │                   │ IndexedDB: received │
   │ allowance, spent log│                   │ tokens (outbox)     │
   └─────────┬───────────┘                   └──────────┬──────────┘
             │ when online: /api/v1/... (rewritten to the API)     │
             ▼                                          ▼
   ┌─────────────────────────────────────────────────────────────┐
   │ API: Hono on Vercel (apps/api)                              │
   │  auth · ledger · payments · allowances · settlement ·       │
   │  payouts                                          (David)  │
   │  ai · bot · fraud · nudges                        (Habeeb) │
   └───────┬───────────────────┬───────────────────┬─────────────┘
           ▼                   ▼                   ▼
     Postgres (Neon)     Novac API            Groq API
                         virtual accounts,    gpt-oss-20b (chat)
                         webhooks, payouts    gpt-oss-120b (fraud)
                                                   ▲
                                                   │
                                 Telegram Bot API (vendors, students)
```

## 2. Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere, Node 22 | One language for engine, web and API |
| Monorepo | pnpm workspaces | Simple, fast, no extra tool |
| Web | Next.js (latest, App Router) + React + Tailwind | The team knows it; good for the landing page; §7 keeps the wallet offline |
| Offline | Serwist (`@serwist/next`) | Maintained successor to `next-pwa`; precaches the app |
| Local storage | IndexedDB via `idb` | Keys, allowance and tokens survive reloads and restarts |
| QR | `qrcode` (show), `qr-scanner` (scan) | Small, work offline, good camera handling |
| Crypto | `@noble/curves` (Ed25519) | Audited, pure JS, same in browser and Node |
| Encoding | `cbor-x` + base64url | Compact tokens that fit in one QR |
| API | Hono on Vercel functions | Light, typed, fast cold starts |
| DB | Postgres on Neon + Drizzle ORM | Free tier, branches per developer |
| Validation | `zod`, schemas shared in `@kobo/shared` | One contract for web, API and bot |
| Payments | Novac (test mode) | Required by the hackathon; money in and out |
| AI | Groq free tier via `groq-sdk` | Free and fast; [AI_LAYER.md](AI_LAYER.md) |
| Chat | Telegram bot via `grammY` | Free, live in minutes, no approval |
| Tests | `vitest` everywhere | One runner |
| Deploy | Vercel (two projects), Vercel Cron, Neon | [DEPLOY.md](DEPLOY.md) |

## 3. Repo layout and ownership

```
kobo/
├── RULES.md, AGENTS.md, CLAUDE.md, CHANGELOG.md, README.md
├── .github/                      Habeeb   CI workflow, PR template
├── apps/
│   ├── web/                      Fuhad    Next.js: landing page + wallet PWA
│   │   ├── app/page.tsx                   landing page (/)
│   │   ├── app/layout.tsx                 root layout, fonts, metadata
│   │   ├── app/manifest.ts                PWA manifest
│   │   ├── app/sw.ts                      Serwist service worker
│   │   ├── app/app/                       the wallet (/app/...), client only
│   │   ├── app/admin/            Habeeb   fraud cases (/admin/fraud)
│   │   ├── components/                    UI components (landing/, wallet/, ui/)
│   │   ├── lib/                           api.ts, store.ts, sync.ts, device.ts, session.ts
│   │   └── next.config.ts                 Serwist plugin, /api rewrite, transpilePackages
│   └── api/
│       ├── api/index.ts                   Vercel entry (hono/vercel)
│       ├── src/app.ts                     builds the Hono app, mounts routes
│       ├── src/server.ts                  local dev server on :8787
│       ├── src/db/client.ts, schema.ts    Drizzle client; schema re-exports every module's tables
│       ├── src/lib/                       env.ts, errors.ts, logger.ts, crons.ts
│       ├── drizzle/                       generated migrations (never hand-written)
│       └── src/modules/
│           ├── auth/             David    users, devices, JWT, PIN
│           ├── ledger/           David    accounts, journals, postings
│           ├── payments/         David    Novac client, top-ups, webhooks
│           ├── allowances/       David    issue, close, release
│           ├── settlement/       David    settle tokens, vendor summary
│           ├── payouts/          David    banks, cash-out
│           ├── ai/               Habeeb   Groq client, loop, tools, limits, evals
│           ├── bot/              Habeeb   Telegram webhook, linking, commands
│           ├── fraud/            Habeeb   fraud cases, review agent, admin routes
│           └── nudges/           Habeeb   rules, cron
├── packages/
│   ├── engine/                   Fuhad    offline protocol, pure TS
│   └── shared/                   shared   zod schemas (api.ts), money.ts, errors.ts
└── docs/
```

Each API module has the same shape:

```
src/modules/<name>/
  schema.ts       Drizzle tables for this module (re-exported from src/db/schema.ts)
  service.ts      business logic; the only place that touches its tables
  routes.ts       Hono routes; validate with zod, call service, map errors
  index.ts        the module's public functions for other modules
  *.test.ts       tests next to the code
```

**Module rule:** a module may import another module's `index.ts` only. Never its `service.ts` or `schema.ts`, and never query another module's tables directly.

## 4. Who calls what (internal contracts)

| Function | Lives in | Owner | Called by |
|---|---|---|---|
| `requireAuth`, `requireRole`, `rejectFrozen` | auth | David | every route module |
| `getUser(id)`, `freezeUser(id, reason)`, `unfreezeUser(id)` | auth | David | fraud, bot |
| `postJournal(kind, ref, postings, opts?)` | ledger | David | payments, allowances, settlement, payouts |
| `getBalances(userId)` | ledger | David | auth (`/me`), ai tools, bot, nudges |
| `listTransactions(userId, opts)` | ledger | David | ai tools, `/transactions` |
| `settleTokens(tokens, uploader)` | settlement | David | settlement route, allowance close |
| `getVendorSummary(userId, date)` | settlement | David | ai tools, bot `/today` |
| `getPaymentStatus(userId, ref)` | settlement | David | ai tool `explain_transaction` |
| `requestPayout(userId, amountKobo, idempotencyKey)` | payouts | David | payouts route, bot confirm button |
| `getPayout(userId, id?)` | payouts | David | ai tools |
| `onFraudDetected(event)` | fraud | Habeeb | settlement |
| `sendTelegram(userId, text, opts?)` | bot | Habeeb | fraud, nudges |

Signatures and types are in each module's `index.ts` and in the task files.

## 5. The main flows

### 5.1 Sign up

```
Web: register form ──POST /v1/auth/register──▶ auth: create user, wallet + offline_reserved accounts
Web ◀── { token, user } ── store JWT in IndexedDB
Web: generateKeyPair() (engine) ──POST /v1/devices { devicePublicKey }──▶ auth: save device
Web: store device private key in IndexedDB
```

### 5.2 Top up

```
Web ──POST /v1/topups/account──▶ payments: create Novac virtual account (first time) ──▶ Novac
Web ◀── { bankName, accountNumber, accountName }
Student transfers from their bank app (or USSD) to that account
Novac ──POST /v1/webhooks/novac──▶ payments: verify signature, store event, re-fetch, postJournal('topup')
Web (polling /v1/me every 5s on the top-up screen) sees the new balance
```

### 5.3 Load offline money

```
Web ──POST /v1/allowances { deviceId, amountKobo }──▶ allowances: checks, postJournal('allowance_issue'),
                                                     signAllowance (engine) with ISSUER_PRIVATE_KEY
Web ◀── { allowance: "KOBO1.…", expiresAt } ── save PayerState in IndexedDB
```

### 5.4 Pay offline (no network on either phone)

```
Vendor: createRequest() ──QR──▶ Student: scan, decode, show name + amount, PIN
Student: createPaymentToken() → save new PayerState (WEB-5) → show QR
Student ──QR──▶ Vendor: verifyPaymentToken() with the cached issuer public key → outbox → Paid ✓
```

### 5.5 Settle (whichever phone is online first)

```
Phone ──POST /v1/settlements { tokens }──▶ settlement: verify again (engine), dedupe on (allowanceId, seq)
   new → postJournal('settlement') : payer offline_reserved → vendor wallet + fee
   same bytes → duplicate (nothing)
   different bytes → double spend → pay vendor, fraud cover, freeze payer, onFraudDetected
Phone ◀── per-token results ── mark tokens Settled
```

### 5.6 Cash out

```
Vendor (web or Telegram Confirm) ──▶ payouts.requestPayout: checks, postJournal('payout'), Novac transfer
Novac webhook or poll cron ──▶ postJournal('payout_succeeded' | 'payout_failed')
```

### 5.7 Ask the assistant

```
Telegram ──POST /v1/bot/telegram──▶ bot: linked user? command? → fixed reply (no model)
                                         free text? → ai.runAgent (Groq, ≤ 4 rounds, read-only tools)
Telegram ◀── reply (and Confirm/Cancel buttons for a payout draft)
```

## 6. Environments

| Env | Web | API | DB |
|---|---|---|---|
| local | `localhost:3000` | `localhost:8787` | Neon branch `dev-<name>`; tests use `TEST_DATABASE_URL` |
| preview | Vercel preview per PR (`kobo-web`) | Vercel preview (`kobo-api`) or the shared `preview` API | Neon branch `preview` |
| production (demo) | `kobo-oau.vercel.app` (or similar) | `kobo-api.vercel.app`, reached through the web's `/api/*` rewrite | Neon `main` |

Novac runs on **live keys in production only** (the Jam requires live payments); local and preview use test keys. See [DEPLOY.md](DEPLOY.md) §5.1.

## 7. Next.js and offline: the rules

Next.js leans on the server, but the wallet must run in airplane mode. These are RULES.md WEB-1 to WEB-6 in practice:

1. **The wallet is a static client app.** Every page under `app/app/` starts with `"use client"` and fetches nothing on the server. `next build` must show every `/app` route as `○ (Static)`.
2. **No server features in the wallet:** no data-fetching Server Components, no Server Actions, no `middleware.ts`, no cookie sessions, no dynamic segments that need the server. Use query strings (`/app/pay/confirm?r=KOBO1...`) or client state.
3. **Auth lives in the browser.** The JWT is in IndexedDB and sent as `Authorization: Bearer` by `lib/api.ts`. A `useSession()` hook redirects to `/app/login` on the client when there's no token.
4. **All data goes through the Hono API** at `/api/v1/...`. `next.config.ts` rewrites `/api/:path*` to `${API_URL}/:path*`. The web app has no route handlers that touch the database.
5. **Serwist precaches** the build output, fonts, icons and the issuer public key, and **never caches** `/api/*`.
6. **Browser-only code** (IndexedDB, camera, `crypto.getRandomValues`, engine signing) runs only in effects or event handlers, so the build doesn't run it on the server.
7. **The landing page** (`app/page.tsx`) is a normal static page and may be a Server Component.

Serwist's Next.js setup depends on the Next.js version (for example, which bundler it supports). Follow Serwist's current docs for the version in `package.json` and record anything unusual in [DEVELOPMENT.md](DEVELOPMENT.md).

## 8. What happens when things fail

| Failure | What the user sees | What the system does |
|---|---|---|
| No network on either phone | Nothing different; pay and receive work | Tokens queue in IndexedDB |
| No network for days | Payments still work until the allowance expires (72h) | Vendor has 7 days after expiry to upload |
| Novac down during top-up | "Top-ups are slow right now. Your transfer is safe; it'll show up when the bank confirms." | Webhooks retry; we re-fetch on the next event |
| Novac down during cash-out | Payout shows **Pending** | Poll cron retries status; money stays in `payout_clearing` |
| API down | Offline features work; online buttons say "Needs data" or show a retry | Sync retries every 30s |
| Groq rate-limited or down | "I'm a bit busy, try /balance or /today" | Commands still work; fraud review retries by cron |
| Telegram down | Nothing in the app changes | Nudges skipped that day |
| Phone lost or wiped with unsynced tokens (payer) | Vendor still has their copy | Vendor's upload settles it |
| Phone lost or wiped with unsynced tokens (vendor) | Payer's phone still has the spent log | Payer's upload settles it |
| Both phones lost before either syncs | The payment is lost | Rare; capped at ₦2,000; documented risk |
| Clocks wrong on a phone | Engine allows 24h slack | Server uses its own clock for expiry |
