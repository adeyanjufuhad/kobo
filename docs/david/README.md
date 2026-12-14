# Tasks for David

You own the money side of the API: auth, the ledger, Novac top-ups, allowances and settlement, and payouts. If money is wrong the demo is over, so your tests matter most. Each task is one branch and one PR. Read [RULES.md](../../RULES.md) (especially MONEY-1 to MONEY-7) and the task's **0. Read this first** before starting.

**Do today (Tue 8):** get Novac test-mode keys and start filling the reference table in [PAYMENTS.md](../PAYMENTS.md) §3.1. Key approval is the thing most likely to block us.

| # | Task | Size | Starts after | Day | Status |
|---|---|---|---|---|---|
| 01 | [Database, accounts and auth](TASK-01-db-and-auth.md) | L | F-01, Neon from H-01 | Wed 9 | Merged (#8) |
| 02 | [The ledger](TASK-02-ledger.md) | L | D-01 | Thu 10 | Merged (#22) |
| 03 | [Novac top-ups and webhooks](TASK-03-novac-topups.md) | L | D-02 | Fri 11 | Code merged (#27, **built by Fuhad**); top-up e2e verified in `payments/e2e.test.ts` (real test-mode top-up and dashboard webhook still manual). `novac.ts` and `test/fakes/novac.ts` are ready for D-05. |
| 04 | [Allowances and settlement](TASK-04-allowances-settlement.md) | XL | D-02, F-02 | Sat 12 | Merged (#12 by Fuhad); Milestone B proven in a local test (`settlement/milestone-b.test.ts`), the live two-phone run is left |
| 05 | [Payouts and vendor endpoints](TASK-05-payouts.md) | M | D-03, D-04 | Sun 13 | Merged (#29, reviewed after merge in #31); cash-out e2e verified in `payouts/e2e.test.ts` (real test-mode payout still manual) |

## Work split (Mon 14 December)

To finish before Tuesday's demo, Fuhad has taken **D-03 (Novac top-ups)**. David (and David's agent): **start D-05 (payouts) now**; don't start D-03.

- D-05's Novac functions are in `payments/novac.ts` now (`listPayoutBanks`, `resolveAccountName`, `initiateTransfer`, `getTransfer`, exported from `payments/index.ts`), with the signatures in [PAYMENTS.md §3.2](../PAYMENTS.md). `git pull` and use them.
- In tests use `novacFake` from `apps/api/test/fakes/novac.ts` (its header shows the `vi.mock` lines). Register your result handler with `onPayoutResult(handlePayoutResult)` from `payments/index.ts`; payout webhooks that arrive before that are stored as `no handler` and can be replayed.
- The bot's Confirm button waits for `payouts.requestPayout`; `bot/data.ts` has the `TODO(D-05)` to swap in.

Agree the `onFraudDetected` signature with Habeeb on day 1 (it's in D-04 and H-04).

Status values: Not started · In progress · In review · Merged.
