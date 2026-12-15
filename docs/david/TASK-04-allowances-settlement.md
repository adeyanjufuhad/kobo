# TASK-04: Allowances and settlement

**Owner:** David · **Branch:** `david/task-04-allowances-settlement` · **PR title:** `TASK-04: Allowances and settlement`
**Size:** XL (1.5 days) · **Starts after:** David TASK-02, Fuhad TASK-02 (engine) · **Runs in parallel with:** Fuhad TASK-04, Habeeb TASK-04 (fraud module; agree the `onFraudDetected` signature on day 1)
**Unblocks:** Milestone B, Fuhad TASK-05, Habeeb TASK-04/05

## 0. Read this first

1. [OFFLINE_PROTOCOL.md](../OFFLINE_PROTOCOL.md), all of it (you're the server half).
2. [PAYMENTS.md](../PAYMENTS.md) §2.2, §4, §5, §7, §8, §9.
3. RULES.md MONEY-2, MONEY-3, MONEY-6, MONEY-7.
4. [API.md](../API.md) "Offline" section and the cron table.
5. [DATA_MODEL.md](../DATA_MODEL.md) §4.

## The idea in one paragraph

Before going offline, a student converts wallet money into a signed allowance held on their phone (`allowance_issue`). Later, signed payment tokens arrive from whichever phone gets online first; settlement re-verifies each one with the engine, pays the vendor minus the fee, and is safe to run any number of times in any order. When two different tokens claim the same `(allowance, seq)`, or the total goes past the allowance, we still pay the honest vendor, cover the gap from the payer's wallet then `fraud_loss`, freeze the payer and tell the fraud module. Unspent allowance money returns to the wallet when the allowance is closed or after it expires.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/api/src/modules/allowances/{schema,service,routes,index}.ts` + tests | `allowances` table; issue, close, current, release cron |
| `apps/api/src/modules/settlement/{schema,service,routes,index}.ts` + tests | `payment_tokens`, `conflicting_tokens`; `settleTokens`, vendor summary, payment status |
| `apps/api/src/lib/issuer.ts` | loads `ISSUER_PRIVATE_KEY` once; exports `issuerPrivateKey`, `issuerPublicKey` (auth's `/issuer-key` switches to this) |
| `apps/api/test/fixtures.ts` | add `createDevice`, `fundWallet`, `issueTestAllowance`, `payOffline` |
| `apps/api/drizzle/0004_*.sql` | generated |
| `packages/shared/src/api.ts`, `money.ts` | settlement schemas; `vendorFeeKobo(p)` and `VENDOR_FEE_BPS` (add only) |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c david/task-04-allowances-settlement
```

Until Habeeb's fraud module is merged, import `onFraudDetected` from `fraud/index.ts` where he has committed a stub with the agreed signature (ask him for it on day 1); never call fraud internals.

## 3. Contracts

```ts
// allowances/index.ts
export function issueAllowance(userId: string, deviceId: string, amountKobo: number): Promise<IssueResult>;
export function closeAllowance(userId: string, allowanceIdHex: string, tokens: string[]): Promise<CloseResult>;
export function getAllowance(allowanceIdHex: string, tx?: Tx): Promise<AllowanceRow | null>;
export function addSettled(allowanceIdHex: string, amountKobo: number, tx: Tx): Promise<number>;  // returns new settled_kobo
export function releaseExpired(now: Date): Promise<{ released: number }>;
export function openAllowanceSummary(userId: string): Promise<{ allowanceId; deviceId; amountKobo; settledKobo; expiresAt }[]>;

// settlement/index.ts
export function settleTokens(tokens: string[], uploader: { userId: string; pendingCount?: number }): Promise<SettleResult[]>;
export function getVendorSummary(userId: string, date: string /* YYYY-MM-DD Lagos */): Promise<VendorSummary>;
export function getPaymentStatus(userId: string, ref: string): Promise<PaymentStatus | null>;

// fraud/index.ts (Habeeb owns; you call it)
export function onFraudDetected(e: {
  payerId: string; allowanceId: string; seq: number; tokens: [string, string];
  kind: "double_spend" | "overspend" | "after_close";
  coveredFromWalletKobo: number; coveredFromLossKobo: number;
}): Promise<void>;
```

## 4. Allowances

Follow PAYMENTS.md §4 exactly:

1. `POST /v1/allowances` (student, not frozen): validate; `409 allowance_open` if the device has one open; one transaction: insert row, `postJournal("allowance_issue", hex, [wallet −A, reserved +A], { tx, meta })`, `signAllowance(...)` with `maxPaymentKobo = min(MAX_PAYMENT_KOBO, A)`.
2. `POST /v1/allowances/:id/close` (owner): settle the tokens, set `closed_at`, `closing_seq = max seq in the log (or 0)`, release `amount − settled` with `allowance_release`. Idempotent (second call returns the stored result).
3. `GET /v1/allowances/current?deviceId=`.
4. `POST /v1/cron/release-allowances` (CRON_SECRET): `releaseExpired(now)` for allowances past `expires_at + 7 days`, not closed, not released.
5. `/me`'s `openAllowances` uses `openAllowanceSummary`.

## 5. Settlement

`settleTokens` follows PAYMENTS.md §5 step by step. Important details:

- One transaction **per token**; results in input order.
- Engine call: `verifyPaymentToken(token, { mode: "server", issuerPublicKey, now })`.
- Lock the allowance row `for update` before reading `settled_kobo` so parallel uploads on the same allowance serialise.
- Fee: `vendorFeeKobo(P) = floor(P * 50 / 10_000)`; postings `[payer.reserved −P, vendor.wallet +(P − fee), kobo_fees +fee]`, journal meta `{ vendorName, payerName, allowanceId, seq }`.
- Double spend / overspend / after-close: insert into `conflicting_tokens` (unique token hash → a re-upload is `duplicate`), post `settlement_conflict` (ref `hex:seq:hash16`), then `fraud_cover` with `allowNegative: [payer.reserved]`, `freezeUser(payer, kind)`, and after commit `onFraudDetected` wrapped in try/catch (it must never break settlement).
- `addSettled` keeps `allowances.settled_kobo` equal to the sum of tokens (DATA_MODEL.md §4 note).
- `recordSync(uploader.userId, pendingCount)` from the `X-Kobo-Pending-Count` header.
- `POST /v1/settlements`: 1–100 tokens, each ≤ 1,000 chars, else `400 invalid_input`.

Vendor summary per PAYMENTS.md §5 "Vendor summary" and `GET /v1/vendor/summary`. Payment status for the AI tool: given a journal id or `allowanceHex:seq`, return `{ status, amountKobo, vendorName, at }` only if the user is the payer or the vendor.

## 6. Tests

| File | Cases (PAYMENTS.md §9 numbers) |
|---|---|
| `allowances.test.ts` | issue debits wallet and reserves; over max → 400; not enough → 409; second open → 409 with id; close releases `amount − settled` (9); close twice same result; release cron after grace only |
| `settle.test.ts` | happy path pays vendor P − fee and fee account; payer and vendor upload the same token → settles once (6); tampered → invalid; unknown allowance; too late |
| `double-spend.test.ts` | two tokens same seq for two vendors: both paid, payer frozen, cover from wallet then `fraud_loss` exactly, `onFraudDetected` called once even if re-uploaded (7); overspend past allowance handled the same; token with seq above `closing_seq` after close is fraud (9) |
| `order.test.ts` | the same 6 tokens uploaded in 5 random orders give identical final balances (8) |
| `parallel.committed.test.ts` | 10 parallel uploads of overlapping batches: no double credit, invariants hold |
| `summary.test.ts` | Lagos day boundaries (23:30 and 00:30 Lagos) |

Ledger check in `afterEach` (11).

## Done means

- [x] All endpoints in API.md "Offline" plus the release cron work (built by Fuhad in #12, on a temporary ledger until TASK-02)
- [x] PAYMENTS.md §9 items 6–9 and 11 proven by named tests (`settle`, `double-spend`, `order`, `parallel`, `allowances` and `summary` tests; invariants checked after every test)
- [x] Milestone B on the preview deploy: Fuhad's offline payment settles and the vendor's balance goes up (live on production, Tue 15 Dec 00:43: Tolu paid Mama Tolu ₦800 by QR; after the vendor's phone synced her wallet went from ₦14,129 to ₦14,925, the ₦4 fee to kobo_fees, every journal balanced; also `settlement/milestone-b.test.ts`)
- [ ] `onFraudDetected` called with the agreed shape; Habeeb confirms (called as in §3; `fraud/index.ts` is a stub until Habeeb's TASK-04)
- [x] `pnpm check` green; README status + CHANGELOG updated

## Don't

- Don't trust any amount, user or vendor id that isn't inside a verified token (MONEY-6).
- Don't refuse to pay an honest vendor because the payer cheated (MONEY-7).
- Don't verify tokens with your own code; always the engine.
