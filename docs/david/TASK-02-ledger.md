# TASK-02: The ledger

**Owner:** David · **Branch:** `david/task-02-ledger` · **PR title:** `TASK-02: Double-entry ledger`
**Size:** L (1 day) · **Starts after:** David TASK-01 · **Runs in parallel with:** Fuhad TASK-02/03, Habeeb TASK-02
**Unblocks:** David TASK-03, 04, 05; Habeeb TASK-03 (read tools)

## 0. Read this first

1. [PAYMENTS.md](../PAYMENTS.md) §1 and §2, every line. §2 is the spec.
2. RULES.md MONEY-1 to MONEY-3, TEST-1, TEST-3.
3. [DATA_MODEL.md](../DATA_MODEL.md) §2.
4. [API.md](../API.md) `GET /v1/transactions`, `GET /v1/admin/ledger-check`.

## The idea in one paragraph

All money in Kobo lives in a double-entry ledger: every movement is a journal with postings that sum to zero, balances are always computed from postings, and nothing ever updates a balance column (there are none). `postJournal` is the only door; it is idempotent on `(kind, ref)` so retries and duplicate webhooks can't move money twice, and it refuses to take a user's wallet below zero even under concurrent requests. If this is right, the rest of the money code is simple.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/api/src/modules/ledger/schema.ts` | `accounts`, `journals`, `postings` (DATA_MODEL.md §2) |
| `apps/api/src/modules/ledger/service.ts` | `postJournal`, account lookup/creation, balances, transactions, ledger check |
| `apps/api/src/modules/ledger/routes.ts` | `GET /v1/transactions`, `GET /v1/admin/ledger-check` |
| `apps/api/src/modules/ledger/index.ts` | contract (§3) |
| `apps/api/src/modules/ledger/*.test.ts` | tests (§5) |
| `apps/api/src/db/seed.ts` | system accounts (idempotent) |
| `apps/api/drizzle/0002_*.sql` | generated |
| `apps/api/src/modules/auth/routes.ts` | only to replace the `TODO(TASK-02)` in `/me` |
| `packages/shared/src/api.ts` | transactions schemas (add only) |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c david/task-02-ledger
```

## 3. Contract (`ledger/index.ts`)

```ts
export type AccountKind = "wallet" | "offline_reserved" | "novac_clearing" | "payout_clearing" | "kobo_fees" | "fraud_loss";
export type JournalKind = "topup" | "allowance_issue" | "settlement" | "settlement_conflict" | "fraud_cover"
  | "allowance_release" | "payout" | "payout_succeeded" | "payout_failed";

export function userAccount(userId: string, kind: "wallet" | "offline_reserved", tx?: Tx): Promise<string>;  // creates on first use
export function systemAccount(kind: "novac_clearing" | "payout_clearing" | "kobo_fees" | "fraud_loss"): Promise<string>; // cached
export function postJournal(kind: JournalKind, ref: string, postings: Posting[],
  opts?: { allowNegative?: string[]; tx?: Tx; meta?: Record<string, unknown> }): Promise<{ journalId: string; created: boolean }>;
export function getBalances(userId: string, tx?: Tx): Promise<{ walletKobo: number; offlineReservedKobo: number }>;
export function getAccountBalance(accountId: string, tx?: Tx): Promise<number>;
export function listTransactions(userId: string, opts: { limit: number; before?: Date }): Promise<TransactionItem[]>;
export function ledgerCheck(): Promise<{ ok: boolean; problems: string[] }>;
export class LedgerError extends Error { code: "unbalanced" | "bad_amount" | "insufficient_funds" }
```

`LedgerError("insufficient_funds")` maps to `409 insufficient_funds` in the error handler; the others are bugs → 500.

## 4. Build

1. Tables + migration `0002_ledger`.
2. `postJournal` exactly as PAYMENTS.md §2.4: validate, insert journal `on conflict do nothing`, lock user accounts `for update` in id order, check non-negative, insert postings. Use the caller's `tx` when given (settlement and allowances post inside their own transactions).
3. Balances: `select coalesce(sum(amount_kobo), 0) from postings where account_id = $1`. Fine at hackathon scale; add a comment that a balance snapshot table is the next step.
4. `listTransactions`: one row per journal touching the user's `wallet` or `offline_reserved`, mapped to API.md's `TransactionItem` (`direction` from the sign; `label` from `journals.meta`: vendor or payer business name, "Top-up", "Cash-out", "Offline money loaded"/"returned").
5. `ledgerCheck`: the five invariants in PAYMENTS.md §2.5 (the allowance one reads `allowances` through the allowances module's `index.ts` once TASK-04 exists; until then skip it with a `TODO(TASK-04)`).
6. Seed: create the four system accounts if missing. Run in `test/setup.ts` too.
7. Replace `/me`'s placeholder balances.

## 5. Tests

| File | Cases (PAYMENTS.md §9 numbers) |
|---|---|
| `post-journal.test.ts` | unbalanced refused (1); zero or float amount refused; same `(kind, ref)` twice changes balances once and returns `created: false` (2); wallet can't go negative; `allowNegative` lets a listed account go negative; caller's `tx` rollback removes the journal |
| `concurrency.committed.test.ts` | 20 parallel ₦100 debits on a ₦1,000 wallet: exactly 10 succeed, balance 0, never negative (3) |
| `example.test.ts` | replays PAYMENTS.md §2.3 row by row and checks every column (4) |
| `transactions.test.ts` | order newest first; `before` paging; labels |
| `ledger-check.test.ts` | clean DB → ok; a hand-inserted unbalanced journal → problem reported |

Every test file ends with `expect((await ledgerCheck()).ok).toBe(true)` in `afterEach` (11).

## Done means

- [x] `postJournal` and the contract exported as above
- [x] All tests pass, including the concurrency test run 5 times in a row
- [x] `/me` shows real balances
- [x] `GET /v1/transactions` and `GET /v1/admin/ledger-check` match API.md
- [x] No `UPDATE … balance` anywhere (grep)
- [x] `pnpm check` green; README status + CHANGELOG updated
- [ ] Habeeb told the read functions are ready for his tools

## Don't

- Don't add balance columns or caches.
- Don't let any other module insert into `journals` or `postings` directly.
- Don't use floating point anywhere near amounts (MONEY-1).
