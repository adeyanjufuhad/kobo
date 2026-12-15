# API reference

**Owners:** David (accounts, money, offline), Habeeb (bot, admin fraud, crons). **Code:** `apps/api`. **Types:** `packages/shared/src/api.ts` (zod).
**Rules:** ERR-1 to ERR-4, SEC-4 to SEC-6, MONEY-3.

This is the contract between the web app, the bot and the API. Change it here (and in `@kobo/shared`) before changing code.

---

## 1. Basics

- Base path: `/v1`. The web app calls `/api/v1/...` (rewritten to the API).
- JSON in and out, UTF-8. Money is integer kobo (`…Kobo` fields). Times are ISO 8601 strings in responses; the engine's messages use unix seconds.
- Auth: `Authorization: Bearer <jwt>` on every route not marked **public**. The JWT is HS256 with `JWT_SECRET`, 30-day expiry, payload `{ sub: userId, role }`.
- `rejectFrozen` applies to routes marked **not frozen**: a frozen user gets `403 account_frozen`.
- Request bodies are validated with the zod schema from `@kobo/shared`; failure → `400 invalid_input` with a message naming the first bad field in plain words.
- Rate limits (per IP + per user, in-memory per instance, good enough for a hackathon): auth routes 10/min, everything else 120/min → `429 rate_limited`.
- **Idempotency:** `POST /v1/payouts` requires `Idempotency-Key` (uuid). Settlements, webhooks and allowance close are idempotent by design.

## 2. Errors

```json
{ "error": { "code": "insufficient_funds", "message": "You don't have enough in your wallet for that." } }
```

| Status | Code | Default message |
|---|---|---|
| 400 | `invalid_input` | "Check {field}: {reason}." |
| 400 | `allowance_too_large` | "Offline money is up to ₦5,000." |
| 400 | `payout_too_small` | "The smallest cash-out is ₦500." (₦100 on Novac test keys) |
| 400 | `payout_too_large` | "Kobo is in test mode, so each cash-out can be up to ₦200." Only on Novac test keys |
| 401 | `unauthenticated` | "Please log in again." |
| 401 | `wrong_pin` | "That PIN isn't right. {n} tries left." |
| 403 | `forbidden` | "You can't do that." |
| 403 | `account_frozen` | "Your account is paused while we check a payment." |
| 404 | `not_found` | "We couldn't find that." |
| 409 | `phone_taken` | "That number already has an account. Log in instead." |
| 409 | `insufficient_funds` | "You don't have enough in your wallet for that." |
| 409 | `allowance_open` | "This phone already has offline money. Renew it instead." |
| 409 | `bank_not_set` | "Add your bank first." |
| 429 | `pin_locked` | "Too many tries. Try again in 15 minutes." |
| 429 | `rate_limited` | "Slow down a little and try again." |
| 503 | `novac_unavailable` | "Our payment partner isn't answering. Try again in a minute." |
| 503 | `unavailable` | "Kobo isn't available right now. Try again in a moment." |

Codes live in `packages/shared/src/errors.ts` with their default messages so the web app and the bot can show them.

## 3. Endpoints

### Health

| | |
|---|---|
| `GET /v1/health` (public) | `200 { "ok": true, "version": "<git sha>" }` |

### Auth and devices (David)

**`POST /v1/auth/register`** (public)

```json
// request
{ "name": "Tolu Adebayo", "phone": "08031234567", "matric": "CSC/2022/123", "pin": "4821",
  "role": "student", "businessName": null }
// 201
{ "token": "eyJ…", "user": { "id": "0193…", "name": "Tolu Adebayo", "phone": "+2348031234567",
  "role": "student", "businessName": null, "frozen": false, "telegramLinked": false } }
```

Rules: phone normalised to `+234…` (accepts `0803…`, `803…`, `+234803…`); PIN exactly 4 digits and not `0000`/`1234`/all the same digit; `businessName` required for vendors (2–40 chars); name 2–60 chars. Errors: `409 phone_taken`, `400 invalid_input`.

**`POST /v1/auth/login`** (public) `{ phone, pin }` → `200 { token, user }`. Errors: `401 wrong_pin` (with tries left), `429 pin_locked` after 5 failures in 15 minutes.

**`GET /v1/me`** → `200 { user, balances: { walletKobo, offlineReservedKobo }, openAllowances: [{ allowanceId, deviceId, amountKobo, settledKobo, expiresAt }] }`

**`POST /v1/devices`** `{ devicePublicKey: "<64 hex>" , label?: "Chrome on Android" }` → `201 { deviceId }`. Same key again → `200` with the same id. Errors: `400 invalid_input` (not 32 bytes hex), `409` if the key belongs to another user.

**`GET /v1/issuer-key`** (public) → `200 { publicKey: "<64 hex>" }`

### Money in (David)

**`POST /v1/topups/account`** (not frozen) → `200 { bankName, accountNumber, accountName }`. Creates the Novac virtual account the first time. Errors: `503 novac_unavailable`.

**`POST /v1/topups/card`** (not frozen) `{ amountKobo }` (10,000 to 5,000,000) → `200 { reference, checkoutUrl }`. Send the person to `checkoutUrl` (Novac's page); the wallet goes up once Novac's webhook confirms it, so watch `GET /v1/me`. Errors: `400 invalid_input`, `503 novac_unavailable`. See [PAYMENTS.md](PAYMENTS.md) §3.4.

**`POST /v1/webhooks/novac`** (public; signature checked) → always `200` once the signature is valid; `401` if not. See [PAYMENTS.md](PAYMENTS.md) §3.3.

**`GET /v1/transactions?limit=20&before=<iso>`** →

```json
{ "items": [
  { "id": "j_…", "kind": "settlement", "direction": "out", "amountKobo": 80000, "label": "Mama Tolu",
    "status": "settled", "at": "2026-12-14T09:12:00Z" },
  { "id": "j_…", "kind": "topup", "direction": "in", "amountKobo": 300000, "label": "Top-up",
    "status": "settled", "at": "2026-12-14T08:00:00Z" }
], "nextBefore": "2026-12-13T…" }
```

`kind` ∈ `topup | allowance_issue | allowance_release | settlement | payout | payout_failed | fraud_cover`.

### Offline (David, using `@kobo/engine`)

**`POST /v1/allowances`** (student, not frozen) `{ deviceId, amountKobo }` →

```json
{ "allowanceId": "9f2c…", "allowance": "KOBO1.gx…", "amountKobo": 200000, "maxPaymentKobo": 200000,
  "expiresAt": "2026-12-17T09:00:00Z" }
```

Errors: `400 allowance_too_large`, `409 insufficient_funds`, `409 allowance_open` (`{ error, allowanceId }`), `404 not_found` (device).

**`GET /v1/allowances/current?deviceId=`** → `200 { allowanceId, allowance, amountKobo, settledKobo, expiresAt }` or `404`.

**`POST /v1/allowances/:id/close`** (owner) `{ tokens: string[] }` → `200 { releasedKobo, settledKobo, results: SettleResult[] }`. Idempotent.

**`POST /v1/settlements`** `{ tokens: string[] }` (1–100), optional header `X-Kobo-Pending-Count` →

```json
{ "results": [
  { "token": "KOBO1.…", "status": "settled", "allowanceId": "9f2c…", "seq": 1, "amountKobo": 80000 },
  { "token": "KOBO1.…", "status": "duplicate", "allowanceId": "9f2c…", "seq": 1 },
  { "token": "KOBO1.…", "status": "invalid", "reason": "bad_token_signature" },
  { "token": "KOBO1.…", "status": "double_spend", "allowanceId": "9f2c…", "seq": 2 }
] }
```

`reason` ∈ the engine's verify codes plus `unknown_allowance`, `too_late`. Any signed-in user may upload any token (payer or vendor); money only ever moves to the vendor named inside it.

### Money out (David)

**`GET /v1/banks`** → `200 { banks: [{ code, name }] }` (cached 24h).

**`PUT /v1/vendor/bank`** (vendor, not frozen) `{ bankCode, accountNumber }` → `200 { bankCode, bankName, accountNumberLast4, accountName }` (`accountName` null if Novac can't resolve it).

**`GET /v1/vendor/summary?date=2026-12-14`** (vendor) → `200 { date, count, salesKobo, feesKobo, netKobo, pendingKnownKobo }`

**`POST /v1/payouts`** (vendor, not frozen) header `Idempotency-Key: <uuid>`, body `{ amountKobo }` → `201 { payout: { id, status: "pending" | "succeeded" | "failed", amountKobo, bankName, accountNumberLast4, createdAt } }`. Errors: `400 payout_too_small`, `400 payout_too_large`, `409 insufficient_funds`, `409 bank_not_set`, `503 novac_unavailable` (money is returned to the wallet if the transfer couldn't even start).

**`GET /v1/payouts`** → `{ items: Payout[] }`. **`GET /v1/payouts/:id`** → `{ payout }`.

### Bot (Habeeb)

**`POST /v1/bot/link-code`** → `200 { code: "482913", expiresAt, botUrl: "https://t.me/<bot>?start=482913" }`

**`DELETE /v1/bot/link`** → `204` (unlinks Telegram).

**`POST /v1/bot/telegram`** (public; header `X-Telegram-Bot-Api-Secret-Token` must equal `TELEGRAM_WEBHOOK_SECRET`) → `200` always after the secret check.

### Admin (Habeeb for fraud, David for ledger and Novac events)

All require `role = 'admin'` (SEC-5).

| Method and path | Body → Response |
|---|---|
| `GET /v1/admin/fraud-cases?status=open` | `{ items: FraudCaseSummary[] }` |
| `GET /v1/admin/fraud-cases/:id` | `{ case: FraudCase }` with evidence |
| `POST /v1/admin/fraud-cases/:id/resolve` | `{ action: "unfreeze" \| "keep_frozen", note }` → `{ case }` |
| `GET /v1/admin/ledger-check` | `{ ok: boolean, problems: string[] }` ([PAYMENTS.md](PAYMENTS.md) §2.5) |
| `POST /v1/admin/novac-events/:id/replay` | `{ event }` |

### Cron (header `Authorization: Bearer <CRON_SECRET>`)

| Path | Owner | Schedule |
|---|---|---|
| `POST /v1/cron/release-allowances` | David | daily 03:00 |
| `POST /v1/cron/poll-payouts` | David | every 5 minutes (or as often as the Vercel plan allows; see [DEPLOY.md](DEPLOY.md)) |
| `POST /v1/cron/nudges` | Habeeb | daily 07:00 Africa/Lagos |
| `POST /v1/cron/retry-fraud-reviews` | Habeeb | every 15 minutes (or as allowed) |
| `POST /v1/cron/cleanup` | Habeeb | daily: expired link codes, chat messages older than 24h, drafts older than 1h |

## 4. Shared types (`@kobo/shared`)

```ts
export type Role = "student" | "vendor" | "admin";
export type User = { id: string; name: string; phone: string; role: Role; businessName: string | null; frozen: boolean; telegramLinked: boolean };
export type Balances = { walletKobo: number; offlineReservedKobo: number };
export type SettleResult =
  | { token: string; status: "settled"; allowanceId: string; seq: number; amountKobo: number }
  | { token: string; status: "duplicate" | "double_spend"; allowanceId: string; seq: number }
  | { token: string; status: "invalid"; reason: string };
export type Payout = { id: string; status: "pending" | "succeeded" | "failed"; amountKobo: number; bankName: string; accountNumberLast4: string; createdAt: string };
```

Each endpoint has `<Name>Request` and `<Name>Response` zod schemas exported from `api.ts`; route handlers and `lib/api.ts` in the web app both use them.
