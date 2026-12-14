# TASK-05: Payouts and vendor endpoints

**Owner:** David · **Branch:** `david/task-05-payouts` · **PR title:** `TASK-05: Vendor payouts`
**Size:** M (1 day) · **Starts after:** David TASK-03 (novac.ts), TASK-04 · **Runs in parallel with:** Fuhad TASK-05, Habeeb TASK-05
**Unblocks:** Milestone C, Habeeb's payout draft confirm button

> **Mon 14 Dec: start this now.** D-03 is merged: the Novac payout functions are in `payments/novac.ts` and `novacFake` is in `test/fakes/novac.ts`; see the work split in [README.md](README.md).

## 0. Read this first

1. [PAYMENTS.md](../PAYMENTS.md) §2.2 (payout journals), §3.1 (payout rows), §6, §9.10.
2. [API.md](../API.md) "Money out" and the cron table.
3. [DATA_MODEL.md](../DATA_MODEL.md) §5.
4. RULES.md MONEY-3, MONEY-5, ERR-3.

## The idea in one paragraph

Vendors cash out their Kobo wallet to their own bank account through a Novac transfer. A payout first moves money from the vendor's wallet into `payout_clearing`, then asks Novac to send it; the result (immediately, by webhook, or by polling) either completes it or returns the money to the wallet exactly once. Every payout carries an idempotency key, so a double tap, a retry or the Telegram confirm button can never send money twice.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/api/src/modules/payouts/{schema,service,routes,index}.ts` + tests | `payouts` table; banks, bank details, request, list, get, poll cron, result handling |
| `apps/api/drizzle/0005_*.sql` | generated |
| `packages/shared/src/api.ts` | payout schemas (add only) |
| `apps/api/src/modules/payments/index.ts` | only to wire `onPayoutResult` to your handler, if TASK-03 left a hook |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c david/task-05-payouts
```

## 3. Contract (`payouts/index.ts`)

```ts
export function requestPayout(userId: string, amountKobo: number, idempotencyKey: string): Promise<Payout>;
export function getPayout(userId: string, id?: string): Promise<Payout | Payout[] | null>;   // latest 10 when no id
export function handlePayoutResult(reference: string, status: "succeeded" | "failed", reason?: string): Promise<void>;
export function pollPendingPayouts(now: Date): Promise<{ checked: number; changed: number }>;
```

Habeeb's bot calls `requestPayout(userId, draft.amountKobo, draft.id)`; the draft id is the idempotency key.

## 4. Build

1. Table + migration `0005_payouts`.
2. `GET /v1/banks`: `novac.listPayoutBanks()`, cached in memory 24h.
3. `PUT /v1/vendor/bank`: validate 10-digit account number, bank code in the list; `resolveAccountName` if available; save through `auth.setBankDetails`; return last 4 digits only.
4. `requestPayout` exactly as PAYMENTS.md §6:
   - checks in order: vendor, not frozen, bank set, ≥ ₦500, ≤ wallet
   - same idempotency key → return the existing payout, no new journal (unique constraint; on conflict re-read)
   - insert `pending` + `postJournal("payout", id, [wallet −X, payout_clearing +X])` in one transaction, **then** call Novac outside it
   - Novac result → `handlePayoutResult`; timeout → stay pending
   - Novac refused before anything started (`rejected`/`unavailable` on the initiate call) → `payout_failed` journal and `503 novac_unavailable`
5. `handlePayoutResult`: idempotent on payout status; `succeeded` → `payout_succeeded` journal; `failed` → `payout_failed` journal (money back) and `failure_reason`; then `sendTelegram` to the vendor if linked ("₦5,000 is on its way to your GTBank ••1234" / "Your cash-out didn't go through. The money is back in your Kobo wallet."). Import `sendTelegram` from `bot/index.ts`; if the bot isn't merged, skip with a TODO.
6. Register with payments' webhook routing for transfer events.
7. `POST /v1/cron/poll-payouts`: `getTransfer` for pending payouts older than 2 minutes; payouts pending > 24h appear in `ledgerCheck` problems.
8. `GET /v1/payouts`, `GET /v1/payouts/:id` (owner only).
9. Make one real test-mode payout on the preview deploy and confirm it in the Novac dashboard.

## 5. Tests

| File | Cases |
|---|---|
| `request.test.ts` | each validation error; success moves wallet → clearing; same key twice → one payout, one journal (9.10); different keys → two payouts |
| `result.test.ts` | succeeded clears; failed returns money exactly once even if the result arrives 3 times (9.10); webhook then poll with the same result → no change |
| `novac-failure.test.ts` | initiate throws `unavailable` → money back, 503; timeout → pending, then poll succeeds |
| `bank.test.ts` | invalid account number → 400; account name stored; last 4 only in response |

## Done means

- [x] All "Money out" endpoints match API.md
- [ ] A real test-mode payout reaches Novac (reference in the PR, no personal data)
- [x] Full cash-out flow e2e proven against local Postgres with `novacFake` (`payouts/e2e.test.ts`)
- [x] PAYMENTS.md §9.10 proven
- [x] Habeeb's confirm button pays out once when tapped twice (`payouts/bot-confirm.test.ts`, #31)
- [x] `pnpm check` green; README status + CHANGELOG updated

## Don't

- Don't call Novac inside the database transaction (a slow Novac would hold locks).
- Don't send money to any account other than the one saved on the vendor's profile.
- Don't let the bot or any other module bypass `requestPayout`.
