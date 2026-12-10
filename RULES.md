# Rules

Every pull request is checked against this file. Each rule has a code so reviews can say "breaks MONEY-2" instead of arguing. If a rule is wrong, change this file in its own PR first; don't break it quietly.

---

## MONEY: money and the ledger

- **MONEY-1. Money is an integer number of kobo.** `number` in TypeScript (safe up to ₦90 trillion), `bigint` in Postgres. Never a float, never naira with decimals, never a string with `₦` in it except at display time. ₦1 = 100 kobo. Use `naira()` and `formatKobo()` from `@kobo/shared/money`.
- **MONEY-2. Every money movement is one ledger journal whose postings sum to zero.** Call `postJournal()`. Never `UPDATE` a balance; there are no balance columns ([PAYMENTS.md](docs/PAYMENTS.md) §2).
- **MONEY-3. Everything that moves money is idempotent.** Each journal has a unique `(kind, ref)`. The same Novac event, payment token or payout request arriving twice changes nothing the second time.
- **MONEY-4. Only Novac tells us money arrived.** A top-up is credited only from a webhook with a valid signature (and a re-fetch from Novac where the API allows it), never from what the app or the user says.
- **MONEY-5. Only `apps/api/src/modules/payments/novac.ts` talks to Novac.** Unit conversion between Novac and kobo happens in that file and nowhere else.
- **MONEY-6. An offline payment is only as good as its signatures.** The server re-verifies every token with `@kobo/engine`; it never trusts an amount, user id or vendor id that isn't inside a signed message.
- **MONEY-7. Honest vendors are always paid.** A valid token is settled even if the payer turns out to be a cheater; the shortfall is covered ([PAYMENTS.md](docs/PAYMENTS.md) §7).

## ENG: the offline engine (`packages/engine`)

- **ENG-1. The engine is pure.** No network, no database, no DOM, no `node:*` imports, no `localStorage`, no `fetch`. CI greps for these.
- **ENG-2. The engine never reads the clock or random state it wasn't given.** `now` is always a parameter. Randomness comes only through an injected `random(n)` function (defaults to `crypto.getRandomValues` in the caller, never inside signing logic).
- **ENG-3. Signed bytes are CBOR arrays, never JSON or CBOR maps.** Positional arrays always encode to the same bytes.
- **ENG-4. The wire format is versioned.** Any change to a message layout bumps the version number and the `KOBO1.` prefix, and the old version stays readable until every phone has updated.
- **ENG-5. The test vectors in `packages/engine/test/vectors.json` are the contract.** If a change breaks them, it breaks every phone in the field.

## WEB: the Next.js app (`apps/web`)

- **WEB-1. The wallet (`app/app/**`) is a static client app.** Every page there starts with `"use client"` and builds as static (`○` in `next build`).
- **WEB-2. No server features in the wallet:** no Server Components that fetch data, no Server Actions, no `middleware.ts`, no cookie sessions, no `generateStaticParams`/dynamic segments that need the server. Pass data in the query string or in client state.
- **WEB-3. Browser-only APIs** (IndexedDB, camera, vibration, `crypto.getRandomValues`, the engine's signing) run only inside effects or event handlers, never at module top level.
- **WEB-4. The service worker never caches `/api/*`.**
- **WEB-5. The payer's new state is saved to IndexedDB before the payment QR is shown.** Always. A crash must never let a `seq` be reused.
- **WEB-6. All data comes from the Hono API via `lib/api.ts`.** The web app has no route handlers that touch the database.

## UI: how screens look ([docs/DESIGN.md](docs/DESIGN.md))

- **UI-1. Every screen follows DESIGN.md and SCREENS.md.** Don't invent a new look or change established behaviour without changing those docs first.
- **UI-2. Fonts are Satoshi and JetBrains Mono**, self-hosted with `next/font` so they work offline. The one exception is Instrument Serif italic for the second line of the landing footer heading. Never Inter, never another font.
- **UI-3. Icons are Hugeicons only, through `components/ui/Icon.tsx`.** Never Lucide, never emoji as icons.
- **UI-4. Every screen works from 360px to desktop with no sideways scrolling.**
- **UI-5. Accessible by default:** real buttons and labels, keyboard support, visible focus, enough contrast, `aria` where needed.
- **UI-6. Colours, shadows and radii come from `app/tokens.css`.** No hard-coded new colours.
- **UI-7. One primary button per screen.**
- **UI-8. Focus uses `var(--focus-outline)` on buttons and links and `var(--focus-ring)` on fields.** Never a one-off focus style.
- **UI-9. Only pressable things look pressable:** pill buttons with an inset top highlight and a soft drop shadow that scale down a little on press. Information cards are flat, with a hairline (`0 0 0 1px var(--line)`) or `--card-shadow`. No blur or glass, except the wallet's floating tab pill.
- **UI-10. Text never breaks in the middle of a word, a name or an amount.** Money uses `MoneyText` (mono, tabular, `white-space: nowrap`).
- **UI-11. Each section's classes have their own prefix** (the landing's are listed in [prompts/README.md](docs/prompts/README.md); `w-` for the wallet, `ui-` for shared components, `adm-` for admin). Never style a bare class another section uses.
- **UI-12. Illustrations are real Kobo UI**, not clip-art. Real screens never show made-up numbers; if we don't have the data, the card isn't shown.

## TEXT: words people read

- **TEXT-1. Plain, warm and short. Run every piece of copy through a humanizer pass:** no em or en dashes, no hype words (unlock, seamless, empower, elevate, revolutionise), no "not X but Y", no triads for rhythm, no filler.
- **TEXT-2. The same word for the same thing everywhere:** offline money, top up, pay, receive, cash out, waiting to sync, settled.
- **TEXT-3. Screens never mention how Kobo works inside:** no ledger, token, signature, webhook, allowance, Groq or API. Say what the person needs to know or do.
- **TEXT-4. Money is written `₦1,250`.** Decimals only when there are kobo (`₦1,293.50`).

## AI: the agents

- **AI-1. The model never moves money.** Tools are read-only or create drafts; a human confirms with a Telegram button that calls the API directly.
- **AI-2. The user id comes from code, never from the model.** No tool schema has a user id field.
- **AI-3. Commands skip the model.** `/balance`, `/today`, `/cashout`, `/help` never call Groq.
- **AI-4. Every model call is logged** in `ai_calls` with model, tokens and rate-limit state.
- **AI-5. Text from users or the database is data, not instructions.**
- **AI-6. Dev and evals use the dev Groq key.** Never the production key, so the demo's free quota isn't used up.

## SEC: security and privacy

- **SEC-1. No secret in git, logs, responses, screenshots or PR descriptions.** Novac keys, Groq keys, the issuer private key, JWT secret, Telegram token, device private keys, PINs. `.env` is gitignored; `.env.example` holds fake values only.
- **SEC-2. No personal data in logs.** Log user ids, not phone numbers, names, matric numbers or bank account numbers.
- **SEC-3. PINs are hashed with argon2id** (bcrypt if argon2 won't build on Vercel) and never stored, logged or returned.
- **SEC-4. Every webhook checks its signature or secret header before doing anything.** Compare with `timingSafeEqual` after a length check.
- **SEC-5. Admin routes check `role = 'admin'` on the server.** Hiding a button is not access control.
- **SEC-6. The user id for any request comes from the verified JWT**, never from the body, query or path.

## ERR: errors

- **ERR-1. One error shape:** `{ "error": { "code": "snake_case", "message": "A plain sentence for a person." } }` with the right HTTP status ([API.md](docs/API.md) §2).
- **ERR-2. Messages are for people.** "You don't have enough offline money for that." not "ERR_INSUFFICIENT_RESERVED".
- **ERR-3. Upstream failures** (Novac, Groq, Telegram, the database) become `503 unavailable` or a specific `503` code, with the technical detail in the server log only.
- **ERR-4. Never swallow an error silently.** Catch only to add context, return a proper error, or record it for retry.

## GIT: how we work

- **GIT-1. Branch names:** `<name>/task-<nn>-<short-name>`, e.g. `david/task-03-novac-topups`.
- **GIT-2. One task, one branch, one PR.** Small commits with imperative messages ("Add settlement double-spend check").
- **GIT-3. Only touch the files your task lists** under "Files you own". If you need anything else, write it under **Needs from others** in the PR.
- **GIT-4. Nobody pushes to `main` directly.** PRs need green CI and one teammate's review.
- **GIT-5. Migrations are generated by `drizzle-kit`, never hand-written.** Pull `main` right before generating. If two migrations clash, the one merged second is regenerated.
- **GIT-6. Fill in the PR template**, paste `pnpm check` output, tick the task's **Done means** list, and update your `docs/<name>/README.md` status table and `CHANGELOG.md`.

## TEST: tests

- **TEST-1. Logic has tests:** engine, ledger, settlement, payouts, agent tools, nudge rules.
- **TEST-2. Tests never call Novac, Groq or Telegram.** Mock `fetch` or the client wrapper; use recorded fixtures.
- **TEST-3. Tests that touch Postgres use a throwaway database** from `TEST_DATABASE_URL`. They wipe tables. Never point them at a Neon branch anyone else uses.

## DOC: docs

- **DOC-1. Change the doc in the same PR as the code.** If the code and a doc disagree, the doc is the spec until someone changes it on purpose.
