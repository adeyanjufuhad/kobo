# Kobo

**Payments that don't need data.**

**Live app:** <https://kobo-vert.vercel.app>

![Kobo landing page on desktop](docs/screens/landing-1280.png)

## The problem

On the Obafemi Awolowo University (OAU) campus, small daily payments fail even when students have money in the bank. Data runs out mid-week. Network signal drops inside lecture theatres, hostels, and during power outages. Bank transfers hang on pending, and vendors have been burnt by fake transfer screenshots. Cash is scarce, POS agents charge fees, and vendors rarely have change. Every payment app assumes both phones are online at the counter.

## What Kobo does

Kobo is an offline-first campus wallet built as an installable PWA for OAU. Students top up online, move up to ₦5,000 onto their phone as signed offline money for 72 hours, and pay vendors in airplane mode with QR codes. The vendor's phone verifies the payment locally, in seconds, with no network. When either phone reconnects, the payment settles in Kobo's double-entry ledger (0.5% vendor fee, ₦0 for students). Vendors cash out to their bank through Novac and check sales or draft cash-outs on Telegram.

![Kobo mobile view showing the wallet dashboard](docs/screens/landing-360.png)

## How an offline payment works

1. **Load offline money while online.** The server moves up to ₦5,000 from the student's wallet to `offline_reserved` and signs a 72-hour Ed25519 allowance tied to the phone's device key (max ₦2,000 per payment).
2. **Pay in airplane mode.** The vendor enters an amount and shows a request QR. The student scans it, checks the name and amount, confirms with a 4-digit PIN, saves the next sequence number to IndexedDB first, and shows a numbered Ed25519 payment token QR. The vendor scans it and verifies both signatures locally against the cached issuer public key: **Paid**.
3. **Sync and settle automatically.** Whichever phone regains signal first uploads the token to `/v1/settlements`. The server re-verifies both signatures with `@kobo/engine` and posts an idempotent double-entry journal paying the vendor minus the 0.5% fee. An ₦800 offline QR payment has settled end to end on production.

## How we use Novac

Novac is the only way money enters or leaves Kobo, isolated to `apps/api/src/modules/payments/novac.ts`:

- **Virtual accounts:** `POST /v1/topups/account` fetches Novac's NGN bank list and opens a permanent reserved virtual account per user (confirmed against Novac's test API).
- **Card checkout:** `POST /v1/topups/card` opens Novac's hosted payment page and credits the wallet when the webhook for that payment arrives.
- **Webhooks:** `POST /v1/webhooks/novac` checks the webhook URL secret or Novac's documented IP, deduplicates events in `novac_events`, re-verifies collections via Novac's verify endpoint, and credits the wallet with an idempotent ledger journal.
- **Payouts:** Vendors pick a bank from `GET /v1/banks`, verify their account name via `PUT /v1/vendor/bank`, and cash out with `POST /v1/payouts` (with idempotency keys, webhook updates, and a daily poll cron at `/v1/cron/poll-payouts`). Cash-outs are paused on live keys: Novac only accepts live payouts from a server IP it has approved, and we're waiting on that.

**What has run for real:** on 15 December a ₦1,000 test-card payment went through the live app: Novac's webhook arrived, Kobo verified it, and the wallet was credited once. Virtual account creation was also confirmed with test-mode calls. Bank-transfer top-ups and vendor payouts are covered by Postgres end-to-end tests with fixtures shaped like Novac's documented responses; neither has been run against Novac from the live app yet.

## Try a Novac payment

Kobo runs on Novac's **live** keys, so this is **real money**. ₦100 is enough. Cash-outs aren't open yet, so what you add stays in your Kobo wallet to spend at Kobo vendors. It takes about two minutes:

1. Open <https://kobo-vert.vercel.app/app/register> and create a student account.
2. Tap **Top up**, type `100` under **Other amount** and tap **Top up ₦100**. Novac's own payment page opens.
3. Pay with your own debit card.
4. You come back to Kobo and the wallet goes up once Novac's webhook confirms the payment.

Kobo never sees the card. Coming back from Novac's page credits nothing by itself: only a checked webhook does, once per payment and only for the exact amount.

## What the AI can and can't do

Kobo runs on Groq's free tier (`openai/gpt-oss-20b` for Telegram chat, `openai/gpt-oss-120b` for fraud review; ₦0 spent, 18/20 assistant evals passing).

| What it can do | What it can't do |
| --- | --- |
| Answer balance, sales, payment, and payout questions on Telegram in English, Nigerian Pidgin, or Yoruba using 6 scoped tools | Move money. `draft_payout` only creates a draft; a human must tap **Confirm** in Telegram, which calls `requestPayout` directly |
| Run `/balance`, `/today`, `/cashout`, and `/help` directly with zero model calls | Read another person's account. The user ID comes from server code, never from tool arguments |
| Write a plain admin summary and calm payer message when a double spend opens a fraud case | Decide fraud outcomes. Pausing an account is automatic on cryptographic proof; only an admin with a written note can unpause it |
| Send daily Telegram nudges (at most one per person per day) using deterministic rules and no model call | Override rate limits or skip logging. Every model call is logged in `ai_calls` with a daily per-user cap |

## How double spending is caught

Offline cheating cannot be blocked while both phones have no network, so Kobo caps exposure and proves cheating with certainty at settlement:

- Every payment token carries a sequential number (`seq = 1, 2, 3...`) under a signed `allowanceId`, encoded as canonical CBOR arrays and signed by the device key.
- At settlement, `(allowance_id, seq)` is unique in `payment_tokens`. Identical bytes are a harmless duplicate. Two different tokens with the same `(allowance_id, seq)` (or spending past the allowance amount) are cryptographic proof of cheating.
- **Honest vendors are still paid in full.** Any shortfall is covered from the payer's wallet first and then `fraud_loss`. The payer's account is automatically paused, a fraud case opens for human review, and exposure per phone stays capped at ₦5,000 per 72-hour allowance (₦2,000 per payment).

## Tech stack

| Layer | Technology |
| --- | --- |
| Monorepo & runtime | pnpm workspaces, TypeScript, Node 22 |
| Web PWA & landing | Next.js 16 (App Router, static client wallet), React 19, Tailwind CSS 4, Serwist (`@serwist/next`), IndexedDB (`idb`), `qrcode`, `@zxing/browser` |
| Offline engine (`@kobo/engine`) | Pure TypeScript, `@noble/curves` (Ed25519), `cbor-x` (canonical CBOR) |
| API & database | Hono on Vercel Functions, Postgres (Neon), Drizzle ORM, Zod (`@kobo/shared`) |
| Payments | Novac API (live) |
| AI & chat | Groq API (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`), Telegram Bot API (`grammy`) |
| Testing | Vitest, Testing Library, Playwright (offline e2e) |

## Run it locally

Requires Node 22 and pnpm 9. Full setup notes are in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

```bash
pnpm install
cp .env.example .env                 # fill in local env values
pnpm --filter api db:migrate
DEMO_SEED=1 DEMO_PIN=<4 digits> pnpm --filter api db:seed
pnpm dev                             # web on :3000, api on :8787
pnpm check                           # typecheck, lint, engine purity check, and tests
```

## Team

Built for the GDG OAU Builders Jam (7 to 15 December 2026):

- **Fuhad:** offline engine (`packages/engine`), web PWA and landing page (`apps/web`)
- **David:** API money modules (auth, double-entry ledger, Novac top-ups, allowances, settlement, payouts)
- **Habeeb:** AI layer (Telegram bot, assistant agent, fraud review, nudges) and deployment infrastructure

## Further reading

- [`docs/README.md`](docs/README.md) for the full documentation map
- [`docs/SUBMISSION.md`](docs/SUBMISSION.md) for the hackathon submission summary
- [`docs/DEMO.md`](docs/DEMO.md) for the live demo run sheet and video shot list
- [`RULES.md`](RULES.md) for the engineering and money-safety rules enforced across the repo
