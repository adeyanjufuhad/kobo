# Tasks for David

You own the money side of the API: auth, the ledger, Novac top-ups, allowances and settlement, and payouts. If money is wrong the demo is over, so your tests matter most. Each task is one branch and one PR. Read [RULES.md](../../RULES.md) (especially MONEY-1 to MONEY-7) and the task's **0. Read this first** before starting.

**Do today (Tue 8):** get Novac test-mode keys and start filling the reference table in [PAYMENTS.md](../PAYMENTS.md) §3.1. Key approval is the thing most likely to block us.

| # | Task | Size | Starts after | Day | Status |
|---|---|---|---|---|---|
| 01 | [Database, accounts and auth](TASK-01-db-and-auth.md) | L | F-01, Neon from H-01 | Wed 9 | Merged (#8) |
| 02 | [The ledger](TASK-02-ledger.md) | L | D-01 | Thu 10 | Not started |
| 03 | [Novac top-ups and webhooks](TASK-03-novac-topups.md) | L | D-02 | Fri 11 | Not started |
| 04 | [Allowances and settlement](TASK-04-allowances-settlement.md) | XL | D-02, F-02 | Sat 12 | In progress (code merged in #12 by Fuhad; Milestone B left) |
| 05 | [Payouts and vendor endpoints](TASK-05-payouts.md) | M | D-03, D-04 | Sun 13 | Not started |

Agree the `onFraudDetected` signature with Habeeb on day 1 (it's in D-04 and H-04).

Status values: Not started · In progress · In review · Merged.
