# Payments: the ledger, Novac, settlement, payouts

**Owner:** David. Code: `apps/api/src/modules/{ledger,payments,allowances,settlement,payouts}`.

## 1. Money flows

```
Bank / USSD ──Novac──▶ novac_clearing ──▶ student wallet ──▶ student offline_reserved
                                                                   │ (offline payment settles)
                                                                   ▼
vendor bank ◀──Novac payout── payout_clearing ◀── vendor wallet ◀──┘  (fee → kobo_fees)
```

## 2. The ledger

Double-entry. Every money movement is one **journal** with two or more **postings** that sum to zero. Balances are the sum of postings per account. No code ever sets a balance.

### Tables

```sql
accounts (
  id            uuid primary key,
  owner_id      uuid null references users(id),   -- null for system accounts
  kind          text not null,  -- 'wallet' | 'offline_reserved' | 'novac_clearing'
                                --  | 'payout_clearing' | 'kobo_fees' | 'fraud_loss'
  unique (owner_id, kind)
);

journals (
  id          uuid primary key,
  kind        text not null,   -- 'topup' | 'allowance_issue' | 'settlement' | 'allowance_release'
                               -- | 'payout' | 'payout_reversal' | 'fraud_cover'
  ref         text not null,   -- the thing that caused it: novac ref, token key, payout id
  created_at  timestamptz not null default now(),
  unique (kind, ref)           -- this is what makes everything idempotent
);

postings (
  id          bigserial primary key,
  journal_id  uuid not null references journals(id),
  account_id  uuid not null references accounts(id),
  amount_kobo bigint not null   -- + credit to the account, − debit
);
```

`postJournal(kind, ref, postings)` runs in one transaction, checks the postings sum to 0, and if `(kind, ref)` already exists returns the existing journal without posting again.

A wallet or `offline_reserved` balance must never go below zero, except when covering fraud (§6). Check inside the transaction with `SELECT ... FOR UPDATE` on the account row.

### Journals

| Event | Postings |
|---|---|
| Top-up confirmed by Novac | `novac_clearing −X`, `student.wallet +X` |
| Allowance issued | `student.wallet −A`, `student.offline_reserved +A` |
| Token settled | `payer.offline_reserved −P`, `vendor.wallet +(P − fee)`, `kobo_fees +fee` |
| Allowance released | `payer.offline_reserved −R`, `payer.wallet +R` |
| Payout requested | `vendor.wallet −X`, `payout_clearing +X` |
| Payout succeeded | `payout_clearing −X`, `novac_clearing +X` |
| Payout failed | `payout_clearing −X`, `vendor.wallet +X` |
| Fraud cover | `payer.wallet −…` then `fraud_loss −…`, to fill the gap in `offline_reserved` |

The fee is `floor(P * 0.005)` kobo. Make it a constant `VENDOR_FEE_BPS = 50`.

## 3. Novac

Novac is the only way money enters or leaves. **Use test mode keys only.**

Docs: <https://developer.novacpayment.com> (full page list: <https://developer.novacpayment.com/llms.txt>)

| What we need | Novac section |
|---|---|
| A permanent account number per user for top-ups | [Virtual accounts](https://developer.novacpayment.com/api-reference/virtual-account/introduction) (create, bank list, lookup by reference) |
| USSD and bank transfer collection (fallback) | Custom Checkout: retrieve banks' USSD codes, complete a USSD payment, complete a bank transfer payment |
| Knowing a payment arrived | Webhooks (confirm event names and the signature header in the docs) |
| Paying vendors | [Payouts](https://developer.novacpayment.com/api-reference/payouts/introduction): [initiate a transfer](https://developer.novacpayment.com/api-reference/payouts/initiate-transfer), [payout banks](https://developer.novacpayment.com/api-reference/payouts/retrieve-payout-banks) |

### Reference table: fill this in as you build

Do not guess field names. When you confirm one from the docs or a test-mode response, write it here so Habeeb and Fuhad can rely on it.

| Thing | Endpoint / field | Confirmed? |
|---|---|---|
| Auth header format | | |
| Create virtual account: request body | | |
| Virtual account: response fields (account number, bank, name) | | |
| Webhook: event name for a funded virtual account | | |
| Webhook: signature header and how to check it | | |
| Webhook: our idempotency key (Novac's unique reference) | | |
| Initiate transfer: body (docs say currency, amount, bank code, account number, narration) | | |
| Transfer: status values and how we learn the final status | | |
| Account name lookup before payout (if Novac has one) | | |
| Amount unit (kobo or naira?) | | |

### Rules

1. **Verify every webhook** with the signature before touching the ledger. Store every event in `novac_events` (unique on Novac's reference) even if we ignore it.
2. **Never trust the webhook amount alone** if Novac offers a verify/lookup endpoint: re-fetch the transaction and use that.
3. **One journal per Novac reference.** Use the reference as the journal `ref`.
4. Wrap Novac calls in `apps/api/src/modules/payments/novac.ts`. Nothing else in the codebase calls Novac directly.
5. Convert units in that one file. Inside Kobo everything is kobo.

## 4. Allowances

`POST /v1/allowances { deviceId, amountKobo }`:

1. User not frozen; device belongs to user; `amountKobo ≤ 500_000`; wallet has enough.
2. Only **one open allowance per device**. If one is open, the client must close it first (or the API returns `allowance_open` with its id).
3. In one transaction: insert into `allowances`, post `allowance_issue`, sign with `signAllowance` from `@kobo/engine`.
4. Return the allowance text.

```sql
allowances (
  id             bytea primary key,           -- the 16-byte allowanceId
  user_id        uuid not null,
  device_id      uuid not null,
  amount_kobo    bigint not null,
  max_payment_kobo bigint not null,
  expires_at     timestamptz not null,
  closed_at      timestamptz null,
  released_kobo  bigint null
);
```

A daily cron (`/v1/cron/release-allowances`) releases allowances 7 days past `expires_at`.

## 5. Settlement

`settleTokens(tokens)` follows [OFFLINE_PROTOCOL.md](OFFLINE_PROTOCOL.md) §6 exactly.

```sql
payment_tokens (
  allowance_id  bytea not null,
  seq           int not null,
  token         text not null,
  payer_id      uuid not null,
  vendor_id     uuid not null,
  amount_kobo   bigint not null,
  status        text not null,     -- 'settled' | 'double_spend'
  created_at    timestamptz not null default now(),
  primary key (allowance_id, seq)
);
```

The second, different token of a double spend goes in a separate `conflicting_tokens` table (same columns plus `conflicts_with`). It is still paid to its vendor (§6).

## 6. Fraud cover

When a double spend or overspend is found:

1. Pay the vendor in full, as for any valid token.
2. Take the money from `payer.offline_reserved`; if that's short, from `payer.wallet`; if still short, from `fraud_loss`. One `fraud_cover` journal.
3. Set `users.frozen_at = now()` for the payer. Frozen users can't load allowances, pay or cash out.
4. Call `onFraudDetected({ payerId, allowanceId, seq, tokens })` from Habeeb's fraud module.

## 7. Payouts

`requestPayout(userId, amountKobo)`:

1. Vendor not frozen, bank details set, `amountKobo ≤ wallet`, minimum ₦500.
2. Insert `payouts` row `pending`, post `payout`, call Novac transfer with our payout id as the reference.
3. Final status from webhook or polling → post `payout succeeded` or `payout failed` journal.

```sql
payouts (
  id            uuid primary key,
  user_id       uuid not null,
  amount_kobo   bigint not null,
  bank_code     text not null,
  account_number text not null,
  account_name  text,
  status        text not null,   -- 'pending' | 'succeeded' | 'failed'
  novac_ref     text,
  created_at    timestamptz not null default now()
);
```

The bot's **Confirm** button calls `requestPayout` directly. The model never does.
