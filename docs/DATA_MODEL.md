# Data model

**Owners:** David (§1–§7), Habeeb (§8). **Code:** each module's `schema.ts`, re-exported from `apps/api/src/db/schema.ts`. **Migrations:** `apps/api/drizzle/`, generated (GIT-5).

All tables live in one Postgres database. Ids are uuid v7 (`uuidv7()` from the `uuidv7` package, generated in code) unless noted. Times are `timestamptz`. Money is `bigint` kobo (MONEY-1), mapped to `number` in Drizzle with `mode: "number"`.

---

## 1. Users and devices (auth, David)

```sql
users (
  id                       uuid primary key,
  name                     text not null,
  phone                    text not null unique,          -- +234…
  matric                   text,
  pin_hash                 text not null,
  role                     text not null check (role in ('student','vendor','admin')),
  business_name            text,
  frozen_at                timestamptz,
  frozen_reason            text,
  failed_pin_count         int  not null default 0,
  pin_locked_until         timestamptz,
  telegram_chat_id         bigint unique,
  bank_code                text,
  bank_name                text,
  bank_account_number      text,
  bank_account_name        text,
  last_sync_at             timestamptz,
  last_sync_pending_count  int,
  created_at               timestamptz not null default now()
);

devices (
  id          uuid primary key,
  user_id     uuid not null references users(id) on delete cascade,
  public_key  bytea not null unique,      -- 32 bytes
  label       text,
  created_at  timestamptz not null default now()
);
create index devices_user_idx on devices(user_id);
```

## 2. Ledger (David)

```sql
accounts (
  id        uuid primary key,
  owner_id  uuid references users(id),      -- null for system accounts
  kind      text not null check (kind in ('wallet','offline_reserved','novac_clearing',
                                           'payout_clearing','kobo_fees','fraud_loss')),
  unique (owner_id, kind)                    -- system accounts: unique index on kind where owner_id is null
);
create unique index accounts_system_kind_idx on accounts(kind) where owner_id is null;

journals (
  id          uuid primary key,
  kind        text not null,
  ref         text not null,
  meta        jsonb not null default '{}',   -- e.g. { vendorId, payerId, allowanceId, seq } for display
  created_at  timestamptz not null default now(),
  unique (kind, ref)
);

postings (
  id           bigserial primary key,
  journal_id   uuid not null references journals(id),
  account_id   uuid not null references accounts(id),
  amount_kobo  bigint not null check (amount_kobo <> 0)
);
create index postings_account_idx on postings(account_id);
create index postings_journal_idx on postings(journal_id);
```

## 3. Novac (payments, David)

```sql
virtual_accounts (
  user_id         uuid primary key references users(id),
  provider_ref    text not null unique,      -- Novac's reference for the virtual account
  bank_name       text not null,
  account_number  text not null unique,
  account_name    text not null,
  created_at      timestamptz not null default now()
);

card_topups (                                -- who a card payment is for, saved before Novac sees it
  reference     text primary key,            -- ours, kobo-ct-<uuid>
  user_id       uuid not null references users(id),
  amount_kobo   bigint not null check (amount_kobo > 0),
  created_at    timestamptz not null default now()
);

novac_events (
  id            uuid primary key,
  event_key     text not null unique,        -- type + Novac reference
  type          text not null,
  payload       jsonb not null,              -- raw event, secrets never included
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  error         text
);
```

## 4. Offline (allowances and settlement, David)

```sql
allowances (
  id                bytea primary key,           -- 16 bytes
  user_id           uuid not null references users(id),
  device_id         uuid not null references devices(id),
  amount_kobo       bigint not null,
  max_payment_kobo  bigint not null,
  issued_at         timestamptz not null,
  expires_at        timestamptz not null,
  settled_kobo      bigint not null default 0,   -- running total, updated in the settlement transaction
  closed_at         timestamptz,
  closing_seq       int,
  released_kobo     bigint,
  released_at       timestamptz
);
create index allowances_device_open_idx on allowances(device_id) where closed_at is null and released_at is null;

payment_tokens (
  allowance_id  bytea not null references allowances(id),
  seq           int not null,
  token         text not null,
  token_hash    bytea not null,                  -- sha256(token)
  payer_id      uuid not null references users(id),
  vendor_id     uuid not null references users(id),
  amount_kobo   bigint not null,
  fee_kobo      bigint not null,
  created_at_device timestamptz not null,        -- from the token
  uploaded_by   uuid not null references users(id),
  settled_at    timestamptz not null default now(),
  primary key (allowance_id, seq)
);
create index payment_tokens_vendor_day_idx on payment_tokens(vendor_id, settled_at);
create index payment_tokens_payer_idx on payment_tokens(payer_id);

conflicting_tokens (
  id               uuid primary key,
  allowance_id     bytea not null,
  seq              int not null,
  token            text not null,
  token_hash       bytea not null unique,
  vendor_id        uuid not null references users(id),
  amount_kobo      bigint not null,
  conflicts_with   bytea not null,               -- token_hash of the first token
  created_at       timestamptz not null default now()
);
```

`settled_kobo` is a cache for fast checks; it must always equal the sum of `amount_kobo` over the allowance's `payment_tokens` and `conflicting_tokens`. The ledger check verifies it.

## 5. Payouts (David)

```sql
payouts (
  id                    uuid primary key,
  user_id               uuid not null references users(id),
  idempotency_key       uuid not null unique,
  amount_kobo           bigint not null,
  bank_code             text not null,
  bank_name             text not null,
  account_number        text not null,
  account_name          text,
  status                text not null check (status in ('pending','succeeded','failed')),
  novac_ref             text,
  failure_reason        text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index payouts_pending_idx on payouts(created_at) where status = 'pending';
```

## 6. Migration order

Each task generates its own migration after pulling `main`. Expected order (numbers may shift; whoever merges second regenerates):

| # | Name | Task |
|---|---|---|
| 0001 | `auth` (users, devices) | David TASK-01 |
| 0002 | `ledger` (accounts, journals, postings) | David TASK-02 |
| 0003 | `payments` (virtual_accounts, novac_events) | David TASK-03 |
| 0004 | `offline` (allowances, payment_tokens, conflicting_tokens) | David TASK-04 |
| 0005 | `payouts` | David TASK-05 |
| 0006 | `bot` (bot_links, payout_drafts, chat_messages) | Habeeb TASK-02 |
| 0007 | `ai` (ai_calls) | Habeeb TASK-03 |
| 0008 | `fraud` (fraud_cases) | Habeeb TASK-04 |
| 0009 | `nudges` (nudges_sent) | Habeeb TASK-05 |

Columns on `users` that another owner needs (`telegram_chat_id`, `last_sync_*`, bank fields) are in David's 0001 from the start, so nobody else edits `users`.

## 7. What never goes in the database

PINs (only the hash), device private keys, the issuer private key, Novac or Groq keys, full card numbers (we never see any), Telegram bot token.

## 8. AI layer tables (Habeeb)

```sql
bot_links (
  code        text primary key,              -- 6 digits
  user_id     uuid not null references users(id) on delete cascade,
  expires_at  timestamptz not null
);
create unique index bot_links_user_idx on bot_links(user_id);

payout_drafts (
  id           uuid primary key,             -- used in Telegram callback data
  user_id      uuid not null references users(id),
  amount_kobo  bigint not null,
  status       text not null default 'open' check (status in ('open','confirmed','cancelled','expired')),
  payout_id    uuid references payouts(id),   -- the foreign key is added with D-05 (payouts doesn't exist before it)
  created_at   timestamptz not null default now()
);

chat_messages (
  id          bigserial primary key,
  chat_id     bigint not null,
  role        text not null check (role in ('user','assistant')),
  content     text not null,
  created_at  timestamptz not null default now()
);
create index chat_messages_chat_idx on chat_messages(chat_id, created_at desc);

ai_calls (
  id                        bigserial primary key,
  user_id                   uuid,
  route                     text not null check (route in ('assistant','fraud')),
  model                     text not null,
  prompt_tokens             int,
  completion_tokens         int,
  status                    text not null check (status in ('ok','rate_limited','error')),
  remaining_tokens_per_min  int,
  latency_ms                int not null,
  created_at                timestamptz not null default now()
);
create index ai_calls_user_day_idx on ai_calls(user_id, created_at);

fraud_cases (
  id                     uuid primary key,
  payer_id               uuid not null references users(id),
  allowance_id           bytea not null,
  seq                    int not null,
  evidence               jsonb not null,
  summary                text,
  message_to_user        text,
  suggested_action       text check (suggested_action in ('keep_frozen','unfreeze_with_warning','needs_human')),
  confidence             text check (confidence in ('low','medium','high')),
  likely_innocent_reason text,
  review_attempts        int not null default 0,
  status                 text not null default 'open' check (status in ('open','resolved')),
  resolution             text check (resolution in ('unfreeze','keep_frozen')),
  resolution_note        text,
  resolved_by            uuid references users(id),
  resolved_at            timestamptz,
  created_at             timestamptz not null default now(),
  unique (allowance_id, seq)
);

nudges_sent (
  user_id   uuid not null references users(id),
  day       date not null,                   -- Africa/Lagos
  rule      text not null,
  sent_at   timestamptz not null default now(),
  primary key (user_id, day)
);
```
