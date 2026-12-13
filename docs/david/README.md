# Tasks for David

You own the money side of the API: auth, the ledger, Novac top-ups, allowances and settlement, and payouts. If money is wrong the demo is over, so your tests matter most. Each task is one branch and one PR. Read [RULES.md](../../RULES.md) (especially MONEY-1 to MONEY-7) and the task's **0. Read this first** before starting.

**Do today (Tue 8):** get Novac test-mode keys and start filling the reference table in [PAYMENTS.md](../PAYMENTS.md) §3.1. Key approval is the thing most likely to block us.

| # | Task | Size | Starts after | Day | Status |
|---|---|---|---|---|---|
| 01 | [Database, accounts and auth](TASK-01-db-and-auth.md) | L | F-01, Neon from H-01 | Wed 9 | Merged (#8) |
| 02 | [The ledger](TASK-02-ledger.md) | L | D-01 | Thu 10 | Merged (#22) |
| 03 | [Novac top-ups and webhooks](TASK-03-novac-topups.md) | L | D-02 | Fri 11 | In progress: **taken by Fuhad** (branch `fuhad/d03-novac-topups`). Don't start it. |
| 04 | [Allowances and settlement](TASK-04-allowances-settlement.md) | XL | D-02, F-02 | Sat 12 | In progress (code merged in #12 by Fuhad; Milestone B left) |
| 05 | [Payouts and vendor endpoints](TASK-05-payouts.md) | M | D-03, D-04 | Sun 13 | **David: do this next.** Not started |

## Work split (Mon 14 December)

To finish before Tuesday's demo, Fuhad has taken **D-03 (Novac top-ups)**. David (and David's agent): **start D-05 (payouts) now**; don't start D-03.

- D-05 needs `payments/novac.ts`, which D-03 writes. Don't wait for it: code against the client contract in [PAYMENTS.md §3.2](../PAYMENTS.md) (`listPayoutBanks`, `resolveAccountName`, `initiateTransfer`, `getTransfer`) and mock it in tests (TEST-2). D-03 will ship those functions with exactly those signatures.
- `apps/api/test/fakes/novac.ts` and the `onPayoutResult` hook in `payments/index.ts` come with D-03. Until then, mock `../payments` in your tests the way the fraud tests mock `../ai`.
- The bot's Confirm button waits for `payouts.requestPayout`; `bot/data.ts` has the `TODO(D-05)` to swap in.

Agree the `onFraudDetected` signature with Habeeb on day 1 (it's in D-04 and H-04).

Status values: Not started · In progress · In review · Merged.
