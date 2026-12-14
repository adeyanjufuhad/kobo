# TASK-03: Novac top-ups and webhooks

**Owner:** David (**taken by Fuhad on Mon 14 Dec**, branch `fuhad/d03-novac-topups`) · **Branch:** `david/task-03-novac-topups` · **PR title:** `TASK-03: Novac top-ups and webhooks`
**Size:** L (1 day, plus the day-1 docs reading) · **Starts after:** David TASK-02 · **Runs in parallel with:** Fuhad TASK-03, Habeeb TASK-03
**Unblocks:** David TASK-05 (shares `novac.ts`), Fuhad S5 top-up screen

## 0. Read this first

1. [PAYMENTS.md](../PAYMENTS.md) §1, §3 (all of it). §3.1 is the table you fill in.
2. RULES.md MONEY-4, MONEY-5, SEC-1, SEC-4, ERR-3, TEST-2.
3. Novac docs: <https://developer.novacpayment.com/llms.txt> (page list), Virtual accounts, Webhooks, Payouts.
4. [API.md](../API.md) `POST /v1/topups/account`, `POST /v1/webhooks/novac`, `POST /v1/admin/novac-events/:id/replay`.
5. [DATA_MODEL.md](../DATA_MODEL.md) §3.

## The idea in one paragraph

Money enters Kobo only through Novac. Each user gets a permanent virtual bank account; when they transfer into it, Novac calls our webhook, and we credit their wallet with a `topup` journal. We trust only signed webhooks (and a re-fetch from Novac where possible), we process each event exactly once, and only one file in the codebase knows what Novac's API looks like, so when a field name turns out different, one file changes.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/api/src/modules/payments/novac.ts` | the Novac client, PAYMENTS.md §3.2 (all functions, including payout ones used by TASK-05) |
| `apps/api/src/modules/payments/schema.ts` | `virtual_accounts`, `novac_events` |
| `apps/api/src/modules/payments/service.ts` | `getOrCreateVirtualAccount`, `handleWebhook`, `replayEvent` |
| `apps/api/src/modules/payments/routes.ts` | the three endpoints |
| `apps/api/src/modules/payments/index.ts` | `getOrCreateVirtualAccount`, `onPayoutResult(handler)` registration (payouts subscribes in TASK-05) |
| `apps/api/src/modules/payments/fixtures/*.json` | recorded Novac responses and webhook bodies (test mode, secrets removed) |
| `apps/api/test/fakes/novac.ts` | `novacFake` for everyone's tests (TESTING.md §4) |
| `apps/api/src/modules/payments/*.test.ts` | tests |
| `apps/api/drizzle/0003_*.sql` | generated |
| `docs/PAYMENTS.md` §3.1 | fill the reference table |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c david/task-03-novac-topups
```

`.env`: `NOVAC_PUBLIC_KEY`, `NOVAC_SECRET_KEY`, `NOVAC_WEBHOOK_SECRET`, `NOVAC_BASE_URL` (test mode only).

## 3. Confirm Novac before coding

1. Fill every row of PAYMENTS.md §3.1 from the docs and from real test-mode calls (`curl` from your machine, keys from env). Write the source for each.
2. Save one real response per call and one webhook body per event type in `fixtures/`, with keys, signatures and personal data replaced by fakes.
3. If a row can't be confirmed (for example, no transaction lookup), write "not available" and keep the matching function returning `null`. Don't invent fields (AGENTS.md §6).

**Check:** the table is filled and the fixtures exist. Push this as the first commit so the team can see it.

## 4. Build

1. `novac.ts` per PAYMENTS.md §3.2: one `request()` helper with auth header, 10s timeout, JSON parse guarded, mapping errors to `NovacError`; amount conversion only here (MONEY-5).
2. `verifyWebhook(rawBody, headers)`: the confirmed algorithm; `timingSafeEqual` after a length check (SEC-4).
3. Tables + migration `0003_payments`.
4. `POST /v1/topups/account` (not frozen): return the stored account or create it with `createVirtualAccount` and store it. Two parallel calls must create one account (unique `user_id`; on conflict re-read).
5. `POST /v1/webhooks/novac` exactly as PAYMENTS.md §3.3, raw body first. Credit with `postJournal("topup", novacReference, [novac_clearing −X, wallet +X], { meta: { label: "Top-up" } })`.
6. `onPayoutResult`: transfer events are passed to a handler registered by the payouts module; until TASK-05 there is none, so store the event and mark it processed with `error: "no handler"` (replayable).
7. `POST /v1/admin/novac-events/:id/replay` (admin): re-run processing for one stored event.
8. Test-mode funding: use Novac's simulate option (from §3.1) to fund a real test account once and watch the balance rise on the preview deploy.

## 5. Tests

| File | Cases |
|---|---|
| `novac.test.ts` | maps each fixture to our type; amount unit conversion both ways; timeout → `NovacError("unavailable")`; non-JSON → `invalid_response`; error messages contain no key |
| `webhook.test.ts` | bad signature → 401, nothing stored (PAYMENTS §9.5); funded event → wallet +X; same event 3 times → credited once (§9.5); unknown account number → stored with error, 200; `other` type ignored; processing error → 200 + `error` set; replay processes it |
| `topup-account.test.ts` | first call creates, second returns the same; parallel calls create one; Novac down → `503 novac_unavailable` |

All with `novacFake`; no network (TEST-2).

## Done means

- [x] PAYMENTS.md §3.1 fully filled with sources (from the docs; no real test-mode call yet)
- [ ] A real test-mode transfer credits a wallet on the preview deploy (screenshot of the balance in the PR, with personal data hidden)
- [x] Full top-up flow e2e proven against local Postgres with `novacFake` (`payments/e2e.test.ts`)
- [ ] Webhook URL set in the Novac dashboard, steps written in DEPLOY.md §5 (steps written; the dashboard is Fuhad's to set)
- [x] Tests pass; `novacFake` used by others (`test/fakes/novac.ts`, ready for D-05)
- [x] No Novac call outside `novac.ts` (grep for the base URL)
- [x] `pnpm check` green; README status + CHANGELOG updated

## Don't

- Don't credit anything from a client request; only from a verified webhook (MONEY-4).
- Don't log raw webhook bodies with signatures or personal data.
- Don't guess a Novac field. Ask in the group or check a test response.
