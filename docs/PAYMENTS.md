# Payments: the ledger, Novac, settlement, payouts

**Owner:** David. **Code:** `apps/api/src/modules/{ledger,payments,allowances,settlement,payouts}`.
**Rules:** RULES.md MONEY-1 to MONEY-7, SEC-4, ERR-3.

If money is wrong, the demo is over and the idea is dead. This doc is deliberately strict. Every rule here has a test in the task files.

---

## 1. Money flows

```
                 Novac (test mode)
                       │ virtual account funded / USSD / transfer
                       ▼
               ┌───────────────┐   topup   ┌──────────────────┐ allowance_issue ┌──────────────────────────┐
  outside ───▶ │ novac_clearing│ ────────▶ │ student.wallet   │ ──────────────▶ │ student.offline_reserved │
               └───────────────┘           └──────────────────┘                 └────────────┬─────────────┘
                       ▲                            ▲ allowance_release                      │ settlement
                       │ payout_succeeded           └────────────────────────────────────────┤
               ┌───────────────┐   payout  ┌──────────────────┐                              ▼
  vendor bank◀ │payout_clearing│ ◀──────── │ vendor.wallet    │ ◀──────────── (amount − fee) + kobo_fees
               └───────────────┘           └──────────────────┘
```

## 2. The ledger

Double-entry. Every money movement is one **journal** with two or more **postings** that sum to zero. A balance is the sum of an account's postings. There are no balance columns anywhere (MONEY-2).

### 2.1 Accounts

| Kind | Owner | Normal sign | May go negative? |
|---|---|---|---|
| `wallet` | each user | positive | No (except via `fraud_cover`) |
| `offline_reserved` | each user | positive | No (except via `fraud_cover`) |
| `novac_clearing` | system | negative (money that came from outside) | Yes |
| `payout_clearing` | system | positive while payouts are in flight | No |
| `kobo_fees` | system | positive | No |
| `fraud_loss` | system | negative when we absorb a loss | Yes |

Every user gets their `wallet` and `offline_reserved` accounts when they register (auth calls `ledger.createUserAccounts(userId)` in the same transaction). System accounts are created once by `ensureSystemAccounts()` at startup.

Sign convention: a **positive** posting adds to the account, a **negative** one takes away. So a ₦3,000 top-up is `novac_clearing −300_000`, `wallet +300_000`.

### 2.2 Journal kinds and postings

`P` is the payment amount, `fee = floor(P × VENDOR_FEE_BPS / 10_000)` with `VENDOR_FEE_BPS = 50`.

| Kind | `ref` (unique with kind) | Postings |
|---|---|---|
| `topup` | Novac's transaction reference | `novac_clearing −X`, `user.wallet +X` |
| `allowance_issue` | allowance id (hex) | `user.wallet −A`, `user.offline_reserved +A` |
| `settlement` | `<allowanceIdHex>:<seq>` | `payer.offline_reserved −P`, `vendor.wallet +(P − fee)`, `kobo_fees +fee` |
| `settlement_conflict` | `<allowanceIdHex>:<seq>:<sha256 of token, first 16 hex>` | as `settlement`, for the second token of a double spend |
| `fraud_cover` | same ref as the settlement it covers | fills a negative `offline_reserved` back to 0 from `payer.wallet`, then `fraud_loss` |
| `allowance_release` | allowance id (hex) | `user.offline_reserved −R`, `user.wallet +R` |
| `payout` | payout id | `vendor.wallet −X`, `payout_clearing +X` |
| `payout_succeeded` | payout id | `payout_clearing −X`, `novac_clearing +X` |
| `payout_failed` | payout id | `payout_clearing −X`, `vendor.wallet +X` |

### 2.3 Worked example

Tolu tops up ₦3,000, loads ₦2,000 offline, pays Mama Tolu ₦800 and ₦500, closes the allowance. Mama Tolu cashes out ₦1,000.

| Step | Journal | Tolu wallet | Tolu reserved | Mama wallet | fees | novac_clearing | payout_clearing |
|---|---|---|---|---|---|---|---|
| Top-up | topup 300_000 | 300_000 | 0 | 0 | 0 | −300_000 | 0 |
| Load | allowance_issue 200_000 | 100_000 | 200_000 | 0 | 0 | −300_000 | 0 |
| Pay ₦800 | settlement 80_000 (fee 400) | 100_000 | 120_000 | 79_600 | 400 | −300_000 | 0 |
| Pay ₦500 | settlement 50_000 (fee 250) | 100_000 | 70_000 | 129_350 | 650 | −300_000 | 0 |
| Close | allowance_release 70_000 | 170_000 | 0 | 129_350 | 650 | −300_000 | 0 |
| Cash out | payout 100_000 | 170_000 | 0 | 29_350 | 650 | −300_000 | 100_000 |
| Novac OK | payout_succeeded | 170_000 | 0 | 29_350 | 650 | −200_000 | 0 |

Every row sums to zero: `170_000 + 0 + 29_350 + 650 − 200_000 + 0 = 0`. A test (`ledger.example.test.ts`) replays exactly this table.

### 2.4 `postJournal`

```ts
postJournal(
  kind: JournalKind,
  ref: string,
  postings: { accountId: string; amountKobo: number }[],
  opts?: { allowNegative?: string[] /* account ids */; tx?: Tx }
): Promise<{ journalId: string; created: boolean }>
```

1. Throw `LedgerError("unbalanced")` if postings don't sum to 0, `LedgerError("bad_amount")` if any amount isn't a safe integer or is 0.
2. In one transaction (or the caller's `tx`):
   1. `insert into journals (kind, ref) … on conflict (kind, ref) do nothing returning id`. If nothing returned, the journal already exists: return `{ created: false }` and post nothing (MONEY-3).
   2. Lock the affected **user** accounts: `select … from accounts where id in (…) for update` in id order (avoids deadlocks).
   3. For each `wallet`/`offline_reserved` account not in `allowNegative`, check `current balance + this posting ≥ 0`, else throw `LedgerError("insufficient_funds")` (the transaction rolls back, including the journal row).
   4. Insert the postings.
3. Return `{ journalId, created: true }`.

### 2.5 Invariants (tests and a daily check)

1. `select sum(amount_kobo) from postings` is always `0`.
2. Every journal's postings sum to `0`.
3. No `wallet` or `offline_reserved` balance is negative, except while a `fraud_cover` is pending inside a transaction.
4. `sum(offline_reserved)` for a user equals the sum over their open allowances of `amount − settled`.
5. `payout_clearing` equals the sum of `pending` payouts.

`GET /v1/admin/ledger-check` (admin) runs these and returns any violation. Run it before the demo.

## 3. Novac

Novac is the only way money enters or leaves (MONEY-4, MONEY-5). **Test mode keys only.**

Docs: <https://developer.novacpayment.com>. Full page list for agents: <https://developer.novacpayment.com/llms.txt>.

| What we need | Novac section |
|---|---|
| A permanent account number per user for top-ups | [Virtual accounts](https://developer.novacpayment.com/api-reference/virtual-account/introduction): create, bank list, lookup by account number, lookup by reference |
| One-off transfer or USSD collection (fallback) | Custom Checkout: retrieve banks' USSD codes, complete a USSD payment, complete a bank transfer payment |
| Knowing money arrived | Webhooks (event names and signature header: confirm in the docs) |
| Paying vendors | [Payouts](https://developer.novacpayment.com/api-reference/payouts/introduction): [retrieve payout banks](https://developer.novacpayment.com/api-reference/payouts/retrieve-payout-banks), [initiate a transfer](https://developer.novacpayment.com/api-reference/payouts/initiate-transfer) |

### 3.1 Reference table: fill in as you confirm

Do not guess (AGENTS.md §6). When you confirm a value from the docs or a test-mode response, write it here in the same PR.

Filled on Mon 14 Dec from Novac's developer docs (TASK-03, built by Fuhad). The auth header, base URL and the two virtual-account rows were confirmed by test-mode calls on 14 Dec; the rest are from the docs only; the fixtures in `payments/fixtures/` copy the docs' examples with fake values.

| Thing | Confirmed value | Source (doc page or test response) |
|---|---|---|
| Base URL (test) | `https://api.novacpayment.com` for test and live; the key decides which | [Environment](https://developer.novacpayment.com/docs/api-basics/environment.md) |
| Auth header format | `Authorization: Bearer <secret key>` (server side; public keys are for checkout only). The docs show both `Bearer <key>` and a bare key; Bearer is what we send, and it works (test-mode calls, 14 Dec) | [API keys](https://developer.novacpayment.com/docs/getting-started/obtain-api-keys.md), [Verify transaction](https://developer.novacpayment.com/docs/accept-payment/manage-payment/verify-transaction.md) |
| Create virtual account: request body | `POST /api/v1/virtual-account` with `reference`, `amount: 0`, `accountType: "reserved"` (permanent), `accountName`, `bankCode`, `firstName`, `lastName`, `customerEmail`, `expiryInMinutes: 0`. **Confirmed by test-mode calls on 14 Dec:** without `customerEmail` Novac answers "One or more required value is missing"; without `bankCode`, "Unable to generate virtual account." The docs mark neither as required. We send `u-<userId>@kobo.invalid` (Kobo collects no email; SEC-2) and the first bank from the bank list | Test-mode calls; [Create virtual account](https://developer.novacpayment.com/api-reference/virtual-account/create-virtual-account.md) |
| Create virtual account: response fields (account number, bank, name, reference) | `{ status, message, data: { accountNumber, accountName, bankCode, bankName, accountType, accountStatus, reference, … } }`. Fetch again: `GET /api/v1/virtual-account/{reference}` | [Dedicated VA](https://developer.novacpayment.com/docs/accounts/create-virtual-account.md), [By reference](https://developer.novacpayment.com/api-reference/virtual-account/retrieve-virtual-account-by-account-number.md) |
| Virtual account bank list: endpoint and `currency` param | `GET /api/v1/virtual-accounts/bank-list?currency=NGN` → `data: [{ bankCode, bankName }]`; test mode lists 5 (first: UBA, `000004`). Confirmed by a test-mode call | Test-mode call; [Bank list](https://developer.novacpayment.com/api-reference/virtual-account/bank-list.md) |
| Webhook: event name for a funded virtual account | No event name of its own. A collection arrives as `{ notify: "transaction" | "wallet_funding" | "banktransfer", notifyType: "successful" | …, data: { transactionReference, amount, transferDetail: { accountNumber, … } } }`; we treat a successful one with `transferDetail.accountNumber` as a funded account. Which `notify` a virtual account sends isn't documented; parseWebhook accepts all three | [Webhooks](https://developer.novacpayment.com/docs/api-basics/webhooks.md) |
| Webhook: event name(s) for payout success and failure | `notify: "payout"` with `notifyType: "successful"` → transfer_succeeded; `"failed"` or `"reversed"` → transfer_failed. Reference in `data.reference` | [Webhooks](https://developer.novacpayment.com/docs/api-basics/webhooks.md) |
| Webhook: signature header and algorithm | **Not available**: Novac signs nothing. It documents one source IP, `18.233.137.110`. We check that IP, or, if `NOVAC_WEBHOOK_SECRET` is set, a `?key=` in the webhook URL (constant-time, SEC-4). Money is credited only after `fetchTransaction` confirms it with Novac (MONEY-4) | [Webhooks](https://developer.novacpayment.com/docs/api-basics/webhooks.md) |
| Webhook: field to use as our idempotency key | Not named by Novac. We use `virtual_account_funded:<data.transactionReference>` and `transfer_*:<data.reference>`; the top-up journal is also unique on `(topup, transactionReference)`. Novac retries 3 times, 5 s apart, until it gets a 200 | [Webhooks](https://developer.novacpayment.com/docs/api-basics/webhooks.md) |
| Verify/lookup a transaction after a webhook (if any) | `GET /api/v1/transaction/{transactionReference}/verify` → `data: { status, transactionReference, amount, currency, transferDetail, … }`, status ∈ pending, verification_pending, successful, failed, abandoned, reversed. Whether it works for virtual-account collections is not yet confirmed by a real call | [Verify](https://developer.novacpayment.com/api-reference/transaction/transaction-verify-ref.md) |
| Payout banks: endpoint | `GET /api/v1/banks/NG` → `{ success, data: [{ bank_name, bank_code }] }` | [Payout banks](https://developer.novacpayment.com/api-reference/payouts/retrieve-payout-banks.md) |
| Account name lookup before payout (if any) | `POST /api/v1/banks/account/verify` with `{ bank_code, account_number, currency: "NGN" }` → `{ success, data: "<account name>" }` | [Verify account](https://developer.novacpayment.com/api-reference/payouts/verify-bank-account.md) |
| Initiate transfer: body (docs mention currency, amount, bank code, account number, narration) | `POST /api/v1/transfers` with `{ reference, amount, bankCode, accountNumber, currency: "NGN", narration }` (all required; `bankName`, `accountName`, `metaData` optional) → `data.status: "pending"` | [Initiate transfer](https://developer.novacpayment.com/api-reference/payouts/initiate-transfer.md) |
| Initiate transfer: our reference field | `reference`, 10 to 50 characters | [Initiate transfer](https://developer.novacpayment.com/api-reference/payouts/initiate-transfer.md) |
| Transfer: test-mode limit and fee | Novac refuses test transfers above ₦200: "Test amount must not be greater than NGN 200." Each one also takes a ₦50 fee from our Novac balance, which Kobo carries. So on test keys `lib/payout-limits.ts` allows ₦100 to ₦200 per cash-out; on live keys it is ₦500 or more with no cap | Live app log and two test-mode transfers, 15 Dec |
| Transfer: status values; how to fetch final status | `GET /api/v1/transfers/{reference}`; status ∈ `pending`, `successful`, `failed` (webhook adds `reversed`, which we treat as failed). Live payouts need our server IP whitelisted by Novac support | [Transfer status](https://developer.novacpayment.com/api-reference/payouts/retrieve-bank-transaction.md), [Make payout](https://developer.novacpayment.com/docs/make-payment/make-payout.md) |
| Amount unit in requests and responses (kobo or naira) | **Naira**, as a decimal number (examples: `amount: 300`, `"500.00"`, `10.5`). novac.ts converts with `toKobo`/`toNaira`; nothing else sees naira (MONEY-5) | [Webhooks](https://developer.novacpayment.com/docs/api-basics/webhooks.md), [Verify](https://developer.novacpayment.com/docs/accept-payment/manage-payment/verify-transaction.md) |
| Open a card checkout | `POST /api/v1/initiate` with `{ transactionReference (16 to 50 characters), amount, currency, redirectUrl, allowedPaymentOptions: "CARD", checkoutCustomerData: { email, firstName, lastName } }` → `data.paymentRedirectUrl` on `checkout.novacpayment.com`. **Takes the public key:** with the secret key it answers 403 "only public key can be used". Confirmed by test-mode calls on 15 Dec | Test-mode calls; [Initiate checkout](https://developer.novacpayment.com/api-reference/checkout/initiate-checkout.md) |
| Verify in test mode | **Don't trust it alone.** For a checkout nobody paid, both verify endpoints answer `successful`, code `00`, with an empty `channel` and `card`, and a `successful` webhook follows. A checkout we never verified sent nothing. So we never verify before Novac's webhook arrives, and a card webhook must show a card was used (§3.4) | Test-mode calls, 15 Dec |
| Webhook for a paid card checkout | `notify: "transaction"`, `notifyType: "successful"`, `data: { channel: "card", transactionType: "sale", amount, chargedAmount, transactionFee, transactionReference, … }`. `amount` is what we asked for; Novac's fee (₦7.50 on ₦500) is separate and Kobo carries it. Confirmed by a real test-card payment on 15 Dec | Test-mode payment, 15 Dec |
| Test-mode way to simulate a funding | **Not documented** for transfers: no simulate endpoint or dashboard button. Card checkout takes Novac's published test cards | [Testing](https://developer.novacpayment.com/docs/api-basics/testing.md) |

### 3.2 The client: `payments/novac.ts`

The only file that calls Novac. Every function:

- uses `fetch` with a 10-second `AbortSignal.timeout`
- converts amounts to and from kobo right here
- returns our own types, never Novac's raw shape
- throws `NovacError(code, message)` with `code` in `unavailable | rejected | not_found | invalid_response`; never includes keys or full raw bodies in the message
- is mocked in every test (TEST-2) using recorded fixtures in `src/modules/payments/fixtures/`

```ts
createVirtualAccount(user: { id: string; name: string; phone: string }): Promise<VirtualAccount>
getVirtualAccount(reference: string): Promise<VirtualAccount>
createCardCheckout(input: { reference: string; amountKobo: number; redirectUrl: string; user: { id: string; name: string } }): Promise<{ url: string }>
verifyWebhook(rawBody: string, headers: Headers, url?: string): boolean   // url carries ?key= when NOVAC_WEBHOOK_SECRET is set
parseWebhook(rawBody: string): NovacEvent | null          // our own shape
fetchTransaction(reference: string): Promise<NovacTransaction | null>   // if Novac supports it
listPayoutBanks(): Promise<{ code: string; name: string }[]>
resolveAccountName(bankCode: string, accountNumber: string): Promise<string | null>   // if supported
initiateTransfer(input: { reference: string; amountKobo: number; bankCode: string; accountNumber: string; narration: string }): Promise<{ status: "pending" | "succeeded" | "failed"; novacRef?: string }>
getTransfer(reference: string): Promise<{ status: "pending" | "succeeded" | "failed" }>
```

`NovacEvent` is our union: `{ type: "virtual_account_funded"; reference; accountNumber; amountKobo; paidAt }`, `{ type: "card_paid"; reference; amountKobo }`, `{ type: "transfer_succeeded" | "transfer_failed"; reference }`, or `{ type: "other"; raw }`.

### 3.3 The webhook

`POST /v1/webhooks/novac`, public, no JWT.

1. Read the **raw** body (`await c.req.text()`), before any JSON parsing.
2. `verifyWebhook` → if false: `401`, store nothing, log `novac_webhook_bad_signature` with no body. Novac signs nothing (§3.1), so this checks the `?key=` secret or Novac's IP.
3. `parseWebhook`, then insert into `novac_events (event_key, type, payload, received_at)` with `on conflict (event_key) do nothing`. If it already existed and was processed, return `200` immediately.
4. Process by type in a transaction:
   - `virtual_account_funded`: find the virtual account → user; if Novac lets us, `fetchTransaction` and use its amount and status (MONEY-4); `postJournal('topup', reference, …)`.
   - `card_paid`: credit a card top-up (§3.4).
   - `transfer_succeeded`/`failed`: hand to payouts (`handlePayoutResult`).
   - `other`: ignore.
5. Set `processed_at`, or `error` if processing threw. **Always answer `200`** once the signature is good, so Novac doesn't retry forever; a failed event is replayed by `POST /v1/admin/novac-events/:id/replay` (admin).

### 3.4 Card top-ups

`POST /v1/topups/card { amountKobo }` (₦100 to ₦50,000, not frozen):

1. Save `card_topups (reference, user_id, amount_kobo)` with our own reference, `kobo-ct-<uuid>`.
2. `createCardCheckout` and return Novac's page address, checked to be `https` on `novacpayment.com`. The card is typed there; Kobo never sees it.
3. Novac sends the person back to `/app/topup?reference=…&status=…`. That address only picks the words on screen. It never credits anything (MONEY-4).
4. The wallet is credited only when Novac's webhook arrives for a reference we saved, shows a card was used (`channel: "card"` or card digits), and a verify call then agrees on status, currency and the exact amount. `postJournal('topup', reference, …)` makes it once only.

A webhook that says `successful` with no sign of a card is stored as `other` and ignored; a later genuine one still credits. We drop card details before storing an event and keep only `cardSeen: true`, so a replay still works.

## 4. Allowances

`POST /v1/allowances { deviceId, amountKobo }` (student, not frozen):

1. Validate: `MIN_PAYMENT_KOBO ≤ amountKobo ≤ MAX_ALLOWANCE_KOBO`; device belongs to the user.
2. If this device has an open allowance (not closed, not past grace): `409 allowance_open` with `{ allowanceId }`. The app closes it first.
3. In one transaction:
   - generate `allowanceId` (16 random bytes); `issuedAt = now`, `expiresAt = now + 72h` (server clock)
   - insert `allowances` row
   - `postJournal('allowance_issue', hex(allowanceId), [wallet −A, offline_reserved +A], { tx })` (throws `insufficient_funds` → `409`)
   - `signAllowance(...)` with `ISSUER_PRIVATE_KEY`
4. Return `{ allowanceId, allowance, amountKobo, maxPaymentKobo, expiresAt }`.

`POST /v1/allowances/:id/close { tokens }` (owner): settle the tokens (`settleTokens(tokens, { role: "payer", userId })`), mark closed with `closed_at`, `closing_seq` (highest seq in the log), then `postJournal('allowance_release', id, [reserved −R, wallet +R])` where `R = amount − settled`. Idempotent: closing twice returns the same result.

`GET /v1/allowances/current?deviceId=` returns the open allowance for that device (for recovering after a reinstall when IndexedDB survived but the app state didn't).

**Release cron** (`POST /v1/cron/release-allowances`, daily): for allowances not closed and with `expires_at + 7 days < now`, release `amount − settled`.

## 5. Settlement

`POST /v1/settlements { tokens: string[] }` (any signed-in user; up to 100 tokens per call). Calls `settleTokens(tokens, uploader)` and returns one result per token, in the same order:

```json
{ "results": [
  { "token": "KOBO1.…", "status": "settled", "allowanceId": "9f…", "seq": 1, "amountKobo": 80000 },
  { "token": "KOBO1.…", "status": "duplicate", "allowanceId": "9f…", "seq": 1 },
  { "token": "KOBO1.…", "status": "invalid", "reason": "bad_token_signature" },
  { "token": "KOBO1.…", "status": "double_spend", "allowanceId": "9f…", "seq": 2 }
] }
```

For each token, in its own transaction:

1. `verifyPaymentToken(token, { issuerPublicKey, now, mode: "server" })`. Invalid → `invalid` with the reason, nothing stored.
2. Load the allowance by id. Missing, or user/device key mismatch → `invalid: unknown_allowance`. Past `expires_at + 7 days` → `invalid: too_late`.
3. If the allowance is closed and `seq > closing_seq` → treat as double spend (step 5).
4. `insert into payment_tokens … on conflict (allowance_id, seq) do nothing returning *`:
   - **inserted** → check the overspend rule (step 6), then `postJournal('settlement', key, …)` → `settled`
   - **not inserted** → read the existing row; if `token` text is identical → `duplicate`; else → step 5
5. **Double spend:** insert into `conflicting_tokens` (unique on the token hash, so re-uploads are duplicates), post `settlement_conflict` paying the second vendor in full, then fraud cover (§7), freeze the payer, call `onFraudDetected` once per `(allowance_id, seq)` → `double_spend`.
6. **Overspend:** if `settled_total(allowance) + P > allowance.amount`, the token is still paid (MONEY-7) and handled like a double spend.
7. Also record the uploader's sync: vendors send `X-Kobo-Pending-Count` (tokens still in their outbox after this call); store `users.last_sync_at` and `last_sync_pending_count` for nudges.

### Vendor summary

`getVendorSummary(userId, date)` (Africa/Lagos day) returns `{ salesKobo, feesKobo, netKobo, count, settledKobo, pendingKnownKobo }`. "Pending known" is only what we can know: tokens the payer uploaded first that the vendor hasn't. Don't invent numbers.

## 6. Payouts

`requestPayout(userId, amountKobo, idempotencyKey)`:

1. Vendor role, not frozen, bank details set (`409 bank_not_set`), `amountKobo ≥ 50_000` (₦500, `400 payout_too_small`), at most ₦200 on Novac test keys (`400 payout_too_large`), `amountKobo ≤ wallet` (`409 insufficient_funds`).
2. `idempotencyKey` (from the `Idempotency-Key` header or the bot's draft id) is unique in `payouts`; repeating it returns the same payout.
3. Insert payout `pending`, `postJournal('payout', payoutId, …)`, then `novac.initiateTransfer({ reference: payoutId, … })`.
4. If Novac answers `succeeded` immediately: `payout_succeeded`. If `failed`: `payout_failed`. If `pending` or the call times out: leave pending; the webhook or `POST /v1/cron/poll-payouts` (every 5 min) settles it.
5. A payout stuck `pending` for 24 hours shows as "Taking longer than usual" and is flagged on the admin ledger check.

## 7. Fraud cover

When settlement finds a double spend or overspend for payer `U`:

1. The second vendor is paid in full like any token (MONEY-7). This can push `U.offline_reserved` below 0 (allowed only inside this transaction).
2. In the same transaction, `postJournal('fraud_cover', ref, …, { allowNegative })` moves money to bring `offline_reserved` back to 0: first from `U.wallet` (as far as it goes), the rest from `fraud_loss`.
3. `auth.freezeUser(U, "double_spend")`.
4. After commit: `fraud.onFraudDetected({ payerId, allowanceId, seq, tokens: [first, second], coveredFromWalletKobo, coveredFromLossKobo })`. It must never throw into settlement.

## 8. Fees

`VENDOR_FEE_BPS = 50` (0.5%), rounded down per payment, in `packages/shared/src/money.ts` so the app can show "You'll get ₦796" before the vendor accepts. Students pay nothing.

## 9. What the money tests must prove

Each is named in the task files. Collected here so a reviewer can tick them:

1. Postings that don't sum to 0 are refused.
2. The same `(kind, ref)` posted twice changes balances once.
3. 20 concurrent debits on a ₦1,000 wallet never take it below 0.
4. The §2.3 example replays exactly.
5. The same webhook three times credits once; a bad signature credits nothing.
6. The same token uploaded by payer and vendor settles once.
7. Two different tokens with the same seq: both vendors paid, payer frozen, fraud cover correct, `onFraudDetected` called once.
8. Tokens uploaded in any order give the same final balances.
9. Close releases exactly `amount − settled`; a later higher seq is fraud.
10. A failed payout returns the money exactly once; the same idempotency key makes one payout.
11. The ledger invariants (§2.5) hold after every test.
