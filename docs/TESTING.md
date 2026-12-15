# Testing

**Rules:** TEST-1 (every money path has a test), TEST-2 (never call Novac, Groq or Telegram from tests), TEST-3 (database tests use `TEST_DATABASE_URL` only).

`pnpm check` runs typecheck, lint and every test in the repo. It must pass before a PR is opened and on CI.

---

## 1. Layers

| Layer | Tool | Where | What |
|---|---|---|---|
| Engine unit | vitest | `packages/engine/src/*.test.ts` | encode/decode, sign/verify, every error code, test vectors |
| Shared | vitest | `packages/shared/src/*.test.ts` | money formatting, phone normalising, schemas |
| API service | vitest + Postgres | `apps/api/src/modules/*/service.test.ts` | ledger, settlement, payouts, fraud, against a real database |
| API routes | vitest + `app.request()` | `apps/api/src/modules/*/routes.test.ts` | status codes, error codes, auth |
| Web components | vitest + Testing Library + jsdom | `apps/web/src/**/*.test.tsx` | screens' states (empty, loading, error) |
| Offline e2e | Playwright | `apps/web/e2e/` | two browser contexts, one set offline, full pay flow |
| AI evals | script | `apps/api/src/modules/ai/evals/` | run by hand against Groq with the dev key; not in `pnpm check` |

## 2. Test database

Each person runs a throwaway Postgres. Easiest on Windows: Docker Desktop.

```bash
docker run -d --name kobo-pg -e POSTGRES_PASSWORD=kobo -p 5433:5432 postgres:16
```

`.env`:

```
TEST_DATABASE_URL=postgres://postgres:kobo@localhost:5433/postgres
```

No Docker? Create a separate Neon branch named `test-<yourname>` and use its URL. Never point `TEST_DATABASE_URL` at the dev or prod database.

`apps/api/test/setup.ts` (global setup):

1. Refuse to run if `TEST_DATABASE_URL` is missing or equals `DATABASE_URL`.
2. Drop and recreate schema `public`, run all migrations.
3. Seed system accounts (`novac_clearing`, `payout_clearing`, `kobo_fees`, `fraud_loss`).

Each test file wraps its tests in a transaction rolled back after each test (`withTestTx` helper), so tests are isolated and fast.

A few tests need several real transactions at once, which can't share a rolled-back one. Put those in a file named `*.committed.test.ts` and use `withCommittedTestDb`: their rows really commit. `vitest.config.ts` runs these files last and one at a time, because `ledgerCheck` totals the whole database and would see their rows. In any other file `withCommittedTestDb` is read only, so a write there fails at once.

## 3. Fixtures

`apps/api/test/fixtures.ts`:

```ts
createUser(tx, { role?: Role; name?: string; frozen?: boolean }): Promise<User>
createDevice(tx, userId): Promise<{ deviceId: string; privateKey: Uint8Array; publicKey: Uint8Array }>
fundWallet(tx, userId, amountKobo): Promise<void>        // posts a topup journal with a fake Novac ref
issueTestAllowance(tx, userId, deviceId, amountKobo): Promise<{ allowance: string; state: PayerState }>
payOffline(state, vendor, amountKobo): { token: string; state: PayerState }  // uses @kobo/engine
authHeader(user): { Authorization: string }
```

Engine fixtures: issuer key `0x01` × 32, device key `0x02` × 32, fixed times. Regenerate vectors with `pnpm --filter @kobo/engine vectors` (only when the format version changes).

## 4. Mocks

| External | How it's mocked |
|---|---|
| Novac | `modules/payments/novac.ts` is the only file that calls Novac. Tests use `vi.mock("./novac")` with `novacFake` from `test/fakes/novac.ts` (records calls, returns canned responses, can be told to fail). Webhook tests sign payloads with a test secret. |
| Groq | `modules/ai/client.ts` exports `chat()`; tests swap in `fakeChat` that returns scripted messages, tool calls, or a 429. |
| Telegram | `sendTelegram` is injected; tests collect sent messages in an array. grammY updates are built from JSON fixtures in `test/fixtures/telegram/`. |
| Time | `vi.useFakeTimers()` with `vi.setSystemTime()` for expiry, crons and nudges. |

CI has no Novac, Groq or Telegram secrets, so a real call fails loudly.

## 5. Must-have tests (summary)

The full lists are in each task file. Minimum across the repo:

- Engine: all 11 verify checks fail with the right code; cumulative overflow refused; save-before-QR order (state persisted before token returned).
- Ledger: every journal sums to zero; duplicate `(kind, ref)` is a no-op; negative wallet refused.
- Webhook: bad signature 401; same event twice credits once.
- Settlement: happy path; duplicate; double spend pays both vendors, charges `fraud_loss`, freezes payer, calls `onFraudDetected` once; overspend past allowance.
- Payout: same Idempotency-Key twice makes one payout; failed payout returns money.
- Bot: model can't move money (no tool does); confirm button is the only path to `requestPayout`; daily limit.
- Fraud agent: malformed model JSON falls back to `needs_human`.
- Web: pay flow shows the QR only after state is saved (mock IndexedDB write delayed → no QR yet).

## 6. Offline e2e (Playwright)

`apps/web/e2e/offline-pay.spec.ts`, run against `pnpm --filter web build && pnpm --filter web start` (the service worker only runs in a production build):

1. Context A (student) and B (vendor) sign in against a local API with seeded users.
2. A loads ₦2,000 offline money.
3. `contextA.setOffline(true)`, `contextB.setOffline(true)`.
4. B creates a ₦800 request; the test reads B's QR text from the DOM (`data-qr` attribute) and feeds it to A's scan screen through the test hook `window.__koboTestScan(text)` (only in vitest and in builds made with `NEXT_PUBLIC_DEMO=1`; `next build` always sets `NODE_ENV=production`, so a `NODE_ENV=test` build isn't possible).
5. A confirms with PIN, shows the token; B scans it the same way; B sees "Paid ₦800".
6. Both go online; within 10 seconds A's history and B's summary show the payment as settled.

How the specs take the network away: Chromium's `setOffline` blocks navigations before the service worker can answer them, and Playwright's request routing bypasses the service worker, so neither behaves like a phone in airplane mode. `offline-shell.spec.ts` starts its own `next start`, loads the app once, kills that server and opens every screen in a new tab (no API needed). `offline-pay.spec.ts` cuts only `/api` with routing and skips itself, with the reason, until the API has auth and the e2e users are seeded. Run with `pnpm --filter web e2e`; it builds with `NEXT_PUBLIC_DEMO=1` and uses the Chrome installed on the machine.

## 7. Manual demo checklist

Run the day before and the morning of demo day (see [DEMO.md](DEMO.md)): two real phones, airplane mode, real camera scanning, one small live Novac top-up, a ₦500 cash-out if live payouts are open (DEPLOY.md §5.1), staged double spend, bot balance question.
