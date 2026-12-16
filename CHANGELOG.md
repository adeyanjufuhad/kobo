# Changelog

One line per merged PR, newest first, under the day it merged. Format: `- TASK-NN (Name): what changed. #PR`

## Wed 16 December 2026

- Fuhad: keep the vendor's open payment request and scan result across offline reloads (`sessionStorage` mirror), keep `?a=` on the scanner back button, and wait for camera frame dimensions before starting ZXing.

## Tue 15 December 2026

- Fuhad: first cash-out completed on the live app: ₦200 in Novac's test mode, confirmed by the webhook in 3 seconds, ledger balanced. README, submission text and demo script now show it, and the demo asks for ₦200 instead of ₦5,000.
- Fuhad: cash-outs fit Novac's test mode, which refuses anything above ₦200: ₦100 to ₦200 per cash-out on test keys in the app, the bot and the assistant, unchanged on live keys. A refusal now says so instead of "try again in a minute".
- Fuhad: README rewritten for judges (screenshots of the main screens, Mermaid architecture, payment and double-spend diagrams), a Settings tab in the wallet's bottom bar, and a bolder dither on the landing page.
- Fuhad: a cash-out Novac refuses now logs Novac's own reason, with account numbers and phone numbers hidden (SEC-2). Two live ₦500 test cash-outs were refused and the money went straight back to the wallet.
- Fuhad: Telegram bot shortcut menu (`/menu`, inline quick buttons under `/menu`, `/help`, `/start` and link confirmation, plus per-chat vendor command menu via `setMyCommands` / `deleteMyCommands`, no model calls).
- Fuhad: card top-up passed live on production: a ₦1,000 Novac test-card payment was credited once by the webhook (₦3,000 → ₦4,000). README, submission text and video script now show it. #41
- TASK-03 (David, built by Fuhad): top up with a card on Novac's own page (`POST /v1/topups/card`, table `card_topups`). Credited only by a Novac webhook that shows a card was used. #40
- Fuhad: submission pack for judges (`README.md`, `docs/SUBMISSION.md`, 3-minute demo video shot list in `docs/DEMO.md`, submission time in `docs/ROADMAP.md`) and calm paused-account copy on the wallet home screen with tests. #39
- Fuhad: API tests no longer fail now and then on the ledger check. Tests that save rows live in `*.committed.test.ts` and run last, one at a time; everywhere else the shared test database is read only. #38
- TASK-04 (Habeeb, fixed by Fuhad): the fraud review says whose money really paid the vendors (code writes the sentence), instead of always saying Kobo covered the loss; DEMO.md §4 has the amounts to use. #37
- TASK-05 (Habeeb, built by Fuhad): daily Telegram nudges at 07:00 Lagos (four rules, one per person per day, no model call) and `pnpm --filter api eval`, 20 assistant cases at 18/20 with the dev key; the assistant now gets the reply language from code. #36
- TASK-05 (Fuhad): offline Playwright e2e green against local API and test DB (offline payment + settlement, all 16 `/app` routes + shell fallback offline, `/api/*` never cached), torch toggle error guard, and build-output Open Graph/Twitter card test.
- TASK-04 (David): Milestone B passed live on production: an ₦800 offline QR payment settled after the vendor's phone synced (₦14,129 → ₦14,925). #34
- TASK-03/04/05 (David): end-to-end Postgres tests proving Milestone B offline settlement (`settlement/milestone-b.test.ts`), vendor cash-out + Novac webhook (`payouts/e2e.test.ts`), and virtual-account top-up + funded webhook (`payments/e2e.test.ts`).
- Fuhad: the assistant's payout status reads real cash-outs; its payment list and explanations use the ledger's `listTransactions` (the same rows as Activity); a student's `/today` shows real payments; the payout poll runs daily; DEPLOY.md §6 matches the real crons. #32

## Mon 14 December 2026

- TASK-05 (David; review by Fuhad): an unclear Novac error no longer refunds a payout Novac may have sent (it asks Novac first; timeouts stay pending); the bot's Confirm now pays out through `requestPayout`. #31
- TASK-03 (David, built by Fuhad): Novac needs `bankCode` and `customerEmail` to open an account (found by test-mode calls; the docs don't say), so top-up accounts now send both. #30
- TASK-05 (David): vendor payouts and bank endpoints: `payouts` schema + migration `0007_payouts`, 24h cached `GET /v1/banks`, `PUT /v1/vendor/bank` (account verification, last-4-only response), idempotent `POST /v1/payouts` (wallet → `payout_clearing` inside tx, Novac transfer outside tx), `GET /v1/payouts` & `GET /v1/payouts/:id`, `handlePayoutResult` wired via `onPayoutResult` with Telegram alerts, `GET`/`POST /v1/cron/poll-payouts`, and `payoutCheck` invariant in `ledgerCheck`.
- TASK-03 (David, built by Fuhad): log why a Novac account couldn't be made; DEPLOY.md §5 says to set `NOVAC_SECRET_KEY` on Vercel first. #28
- TASK-03 (David, built by Fuhad): Novac top-ups: `novac.ts` client (payouts included), `virtual_accounts` and `novac_events`, `POST /v1/topups/account`, the webhook (credits only what Novac's verify confirms, once per reference) and admin replay; PAYMENTS.md §3.1 filled from the docs; `novacFake` for tests. #27
- Docs (Fuhad): work split for the demo: Fuhad takes D-03 (Novac top-ups); David starts D-05 (payouts) now against the PAYMENTS.md §3.2 client contract; D-02 marked merged. #26
- TASK-03 (Habeeb, built by Fuhad): done: Pidgin, balance, last payments and a 5k cash-out draft all answered on the production bot; draft_payout's hint is worded for the person, since the model repeats it. #25

## Sun 13 December 2026

- TASK-03 (Habeeb, built by Fuhad): assistant fixes from the live bot: Pidgin gets a Pidgin reply, draft_payout spells out kobo and says when buttons exist, and a refused draft shows the asked amount and wallet so the model corrects a naira/kobo slip; token use recorded in AI_LAYER §9 (1,724 a turn). #24
- Web (Fuhad): Activity opens a bank-style receipt (logo, status, from/to, method, amount paid, Kobo fee and amount received for vendors, Lagos date and time, copyable reference, Share) as a sheet on phones; every dialog is centred again (Tailwind's reset had removed `margin: auto`); /v1/transactions adds `feeKobo` to a vendor's received payments. #23
- TASK-02 (David): double-entry ledger replacing the temporary ledger module: idempotent `postJournal` with row-level `FOR UPDATE` locking and non-negative enforcement, system account seeding, real `/v1/me` balances, `GET /v1/transactions` with cursor paging, `GET /v1/admin/ledger-check` (including allowance invariant check), and concurrency/worked-example tests.
- Fix (Fuhad): the bot calls Telegram with Node's fetch and a 15-second limit (grammY's node-fetch hung every call on Vercel, so Get my code never answered); tests blank GROQ_API_KEY so none can reach Groq (TEST-2). #21
- TASK-03 (Habeeb, built by Fuhad): Telegram assistant: free text goes to a 4-round gpt-oss-20b loop with the six read-only tools of AI_LAYER §4.3 (cash-out only as a draft with Confirm/Cancel), the user id fixed by the linked chat, trimmed results with ₦ strings, the last 4 messages as memory, 50 messages per Lagos day, and the §4.6 replies when Groq is busy or down. #20
- TASK-04 (Habeeb, built by Fuhad): fraud review retries fit Vercel Hobby: the retry cron runs daily and accepts GET, and opening the admin Open list retries pending reviews (DEPLOY.md §6). #19
- TASK-04 (Habeeb, built by Fuhad): fraud review: settlement's onFraudDetected opens one case per (allowance, seq) with evidence gathered in code (no phone, matric or token text), gpt-oss-120b writes a summary, a calm message to the payer and a suggestion in strict JSON, rate limits are retried by a 15-minute cron then fall back to needs_human; admin pages /admin/fraud, /admin/fraud/case and /admin/ledger, where only an admin with a note can unfreeze. Brings the Groq client (fetch, logs every call to ai_calls) ahead of H-03. #18
- TASK-05 (Habeeb, seed built by Fuhad): `DEMO_SEED=1 pnpm --filter api db:seed` builds the DEMO.md world: Tolu, Kemi, Mama Tolu's Buttery with 9 real settled payments today (₦14,200), Seun's Printing and an admin; running it twice changes nothing. #16
- TASK-02 (Habeeb, built by Fuhad): Telegram bot: link with a 6-digit code, /balance /today /cashout /help /unlink with no model call, cash-out only through the Confirm button (double tap pays once), webhook secret check, cleanup cron; payouts and student /today are marked fakes until D-05 and D-02. #14
- Infra (Fuhad): the API deploys to Vercel as a prebuilt function (`pnpm build:vercel`, `vercel deploy --prebuilt`) at kobo-api-chi.vercel.app; the release cron accepts GET. #13
- TASK-04 (David, built by Fuhad): allowances and settlement: issue, close, current, release cron, settlement with double-spend and overspend cover, vendor summary, on a temporary ledger until TASK-02; 28 money tests on Postgres. #12

## Sat 12 December 2026

- TASK-04 (Fuhad): landing loads offline after the first visit (precached by TASK-05); box ticked in the task file. #11
- TASK-05 (Fuhad): offline polish: every page and image precached, /api never cached, no surprise reloads, install offer and update toast, faster QR scanning with torch and wake lock, demo-only /dev/cheat, Playwright offline e2e. #9
- TASK-01 (David): auth and database foundation: users and devices schema + Drizzle migration, HS256 JWT, argon2id/bcryptjs PIN hashing with 5-try lockout, auth/role/frozen/rate-limit middlewares, register/login/me/devices/issuer-key endpoints, shared auth schemas, and Postgres test harness (`withTestTx`, fixtures). #8

## Fri 11 December 2026

- TASK-04 (Fuhad): PageSpeed mobile after deploy recorded in the task file: Performance 91, Accessibility, Best Practices and SEO 100. #6
- TASK-04 (Fuhad): landing finish: colours moved to tokens, 1200×630 share image, layout shift fixed (CLS 0.142 to 0.001), the sky's shaders compile without blocking, off-screen footer animation paused, screenshots at 360/768/1280. #5

## Thu 10 December 2026

- TASK-04 (Fuhad): landing page: the live kobo-vert.vercel.app page ported into apps/web as it is, with Satoshi, JetBrains Mono and Instrument Serif self-hosted, strict-mode fixes and a landing test. #4
- TASK-03 (Fuhad): wallet app: sign up, top up, load offline money, pay and receive offline by QR, sync, activity, cash out, Telegram link and settings, in the landing page's look with a draggable glass tab pill; runs on a mock API until David's endpoints land. #3

## Wed 9 December 2026

- TASK-02 (Fuhad): offline engine: allowances, requests, payment tokens, verify and compare, with test vectors; uuids travel as 16 bytes so a worst-case token is 372 characters. #2
- TASK-01 (Fuhad): pnpm monorepo with the Next.js web app, Hono API, engine and shared packages wired together; `pnpm check` runs typecheck, lint, engine purity and tests. #1

## Tue 8 December 2026

- Docs: product, architecture, API, data model, offline protocol, payments, AI layer, security, screens, testing, deploy, demo, roadmap, rules, and task files for Fuhad, David and Habeeb.
