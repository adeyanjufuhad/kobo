# TASK-02: The ledger

**For:** David · **Branch:** `david/task-02-ledger` · **Day:** Thu 10 · **Depends on:** TASK-01 · **Unblocks:** TASK-03, TASK-04, TASK-05, Habeeb's agent tools

## Read first

- [PAYMENTS.md](../PAYMENTS.md) §1 and §2, all of it
- [AGENTS.md](../../AGENTS.md) §3 rules 1–3

## Goal

A double-entry ledger that every money movement goes through, which can't lose or create money and can't post the same thing twice.

## Build

```
apps/api/src/db/schema.ts           accounts, journals, postings
apps/api/src/modules/ledger/
  index.ts        postJournal, getBalances, getAccount, ensureSystemAccounts
  service.ts
apps/api/test/ledger.test.ts
```

## Steps

1. Tables exactly as PAYMENTS.md §2.
2. `ensureSystemAccounts()` creates `novac_clearing`, `payout_clearing`, `kobo_fees`, `fraud_loss` once (run at startup or in a migration seed).
3. `postJournal(kind, ref, postings, { allowNegative?: AccountKind[] })`:
   - one DB transaction
   - throw if postings don't sum to 0 or any amount isn't an integer
   - if `(kind, ref)` exists, return the existing journal and post nothing
   - lock the affected user accounts `FOR UPDATE`; throw `insufficient_funds` if a `wallet` or `offline_reserved` would go below 0, unless allowed (fraud cover only)
   - system accounts may go negative (`novac_clearing` is negative by design)
4. `getBalances(userId)` → `{ walletKobo, offlineReservedKobo }`. Wire it into `/v1/me`.
5. `GET /v1/transactions` lists the user's journals with a human label per kind.

## Done when

- [ ] Test: postings that don't sum to 0 are rejected
- [ ] Test: posting the same `(kind, ref)` twice changes balances once
- [ ] Test: 20 concurrent debits on a ₦1,000 wallet never take it below 0
- [ ] Test: the sum of all postings in the database is always 0
- [ ] `/v1/me` shows real balances
- [ ] `pnpm typecheck && pnpm test` pass

## Don't

- Don't add a `balance` column anywhere. Compute it, or cache it in a view if it gets slow (it won't this week).
