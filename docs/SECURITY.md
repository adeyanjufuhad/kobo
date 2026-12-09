# Security

**Owners:** everyone; David signs off on money, Habeeb on the bot and AI, Fuhad on the web app and engine.
**Rules:** SEC-1 to SEC-6, MONEY-1 to MONEY-7, AI-1 to AI-6.

Kobo moves real money in production and test money in the demo. We build it as if it were real.

---

## 1. What we protect

| Asset | Why it matters | Where it lives |
|---|---|---|
| Issuer private key | Anyone holding it can mint offline money | `ISSUER_PRIVATE_KEY` env on kobo-api only |
| Device private keys | Anyone holding one can spend that phone's allowance | IndexedDB on the phone, non-extractable where the browser allows |
| User wallets (ledger) | The money itself | Postgres, moved only by `postJournal` |
| Novac keys and webhook secret | Fake top-ups, real payouts | kobo-api env |
| JWT secret | Anyone holding it can sign in as anybody | kobo-api env |
| Groq key, Telegram token | Cost and impersonation of the bot | kobo-api env |
| Personal data (name, phone, matric, bank account) | NDPA 2023, trust | Postgres |

## 2. Threats and answers

| # | Threat | Answer |
|---|---|---|
| T1 | Payer spends the same offline money twice at two vendors | Sequence numbers + cumulative totals inside device-signed tokens; server detects at settlement on `(allowance_id, seq)`; honest vendors are paid; `fraud_loss` covers it; payer frozen. Exposure is capped by the allowance (₦5,000) and expiry (72h). See [OFFLINE_PROTOCOL.md](OFFLINE_PROTOCOL.md) §9. |
| T2 | Payer edits the amount in a token | Device signature covers every field; vendor check 3 fails. |
| T3 | Someone forges an allowance | Issuer signature; vendor check 1 fails. |
| T4 | Vendor replays a token to be paid twice | Primary key `(allowance_id, seq)`; second upload returns `duplicate`, no money moves. |
| T5 | Vendor screenshots a QR meant for someone else | The token names one `vendorId` and `requestId`; other vendors reject it at check 6. |
| T6 | Stolen phone | PIN gate on the wallet screen and before every offline payment; allowance capped; user can close the allowance from another device (`POST /v1/allowances/:id/close` with no tokens releases only after expiry; see PAYMENTS.md §4). |
| T7 | Fake Novac webhook | Signature check with `NOVAC_WEBHOOK_SECRET` before anything else; amounts re-fetched from Novac where the API allows; idempotent on the event key. |
| T8 | PIN brute force | argon2id hash (bcrypt fallback, SEC-3); 5 tries per 15 minutes per user then `pin_locked`; rate limit per IP. |
| T9 | Prompt injection through the bot ("send my money to…") | The model has no tool that moves money (AI-1). `draft_payout` only creates a draft; a human taps Confirm; payouts only go to the bank already saved on the account. |
| T10 | Bot user reads someone else's data | Every tool runs with the user id from the linked `telegram_chat_id`, never from model output. |
| T11 | Admin route abuse | `requireRole("admin")`; admin accounts created by seed only; no self-promotion endpoint. |
| T12 | Leaked secrets in git | `.gitignore` covers `.env*` except `.env.example`; reviewers reject any key-shaped string; GitHub secret scanning on. |
| T13 | XSS in the web app stealing the JWT or device key | React escaping; no `dangerouslySetInnerHTML`; strict CSP (§6); device key stored as non-extractable `CryptoKey` when WebCrypto Ed25519 is available, else as bytes (accepted risk, documented). |

## 3. Secrets

- Live only in Vercel env (Production, Preview) and in each person's own `.env` (never committed).
- Dev and prod use different values for every secret, including separate Groq keys.
- `ISSUER_PRIVATE_KEY` is generated once with `pnpm --filter @kobo/engine keygen` and pasted into Vercel by Fuhad; it is never sent in chat. The public half goes in `NEXT_PUBLIC_ISSUER_PUBLIC_KEY` and is also served by `GET /v1/issuer-key`.
- Rotation: if a secret leaks, rotate it in Vercel and redeploy. For the issuer key, also close every open allowance (cron with `?all=1`) so old allowances stop being accepted at the next sync.

## 4. PINs and sessions

- 4-digit PIN, argon2id hash (bcrypt if argon2 won't build on Vercel); weak PINs refused (see API.md register rules).
- JWT HS256, 30 days, stored in IndexedDB (not localStorage, not a cookie, see ARCHITECTURE.md §7).
- Logout deletes the JWT and keeps the device key, so offline money already loaded isn't lost; "Remove this phone" deletes both after settling pending tokens.

## 5. Logging

- Log: request id, route, status, duration, user id, error code.
- Never log: PINs, JWTs, keys, full bank account numbers (last 4 only), full tokens (first 12 chars), chat message text (only lengths), Novac raw secrets.
- `novac_events.payload` stores the raw event minus any header secrets.

## 6. Web app hardening (Fuhad)

- Headers from `next.config.ts`: `Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self)`, `X-Content-Type-Options: nosniff`.
- Why `'unsafe-inline'` for scripts: Next.js inlines its hydration scripts in every static page. The alternative is a per-request nonce, which needs `middleware.ts`, and the wallet can't have one (WEB-2). `next dev` also adds `'unsafe-eval'` for fast refresh; production doesn't.
- The camera is used only on scan screens and released when leaving them.
- The service worker never caches `/api/*` responses (WEB-4).

## 7. Privacy (NDPA 2023)

- We collect only name, phone, optional matric, role, business name, bank details for vendors.
- Purpose shown on the register screen in one line: "We use your number to log you in and your name on receipts."
- Telegram chat messages kept 24 hours, then deleted by the cleanup cron.
- Fraud evidence holds ids and amounts, not chat text.
- A user can ask in the bot or settings to delete their account; we keep ledger rows (legal record) but blank name, matric and phone.

## 8. Accepted risks (say them out loud to judges)

- An offline double spend can happen; we cap it, detect it, pay the honest vendor and cover the loss.
- A rooted phone can extract the device key; the cap is the protection.
- In-memory rate limits reset per serverless instance; fine for a campus pilot.
