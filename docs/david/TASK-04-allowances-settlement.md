# TASK-04: Allowances and settlement

**For:** David · **Branch:** `david/task-04-settlement` · **Day:** Sat 12 · **Depends on:** TASK-02, Fuhad TASK-02 (engine) · **Milestone B depends on this**

## Read first

- [OFFLINE_PROTOCOL.md](../OFFLINE_PROTOCOL.md) §6, §7 and §8
- [PAYMENTS.md](../PAYMENTS.md) §4, §5 and §6

## Goal

Load offline money onto a device, settle payment tokens uploaded by either phone, catch double spends, and release unspent money.

## Build

```
apps/api/src/db/schema.ts        allowances, payment_tokens, conflicting_tokens
apps/api/src/modules/allowances/ routes.ts, service.ts   POST /v1/allowances, POST /v1/allowances/:id/close
apps/api/src/modules/settlement/ routes.ts, service.ts   POST /v1/settlements; settleTokens, getVendorSummary
apps/api/src/routes/cron.ts      POST /v1/cron/release-allowances (CRON_SECRET)
apps/api/test/settlement.test.ts builds real tokens with @kobo/engine
```

## Steps

1. Allowance issue per PAYMENTS.md §4: checks, one open allowance per device, ledger journal, `signAllowance`.
2. `settleTokens(tokens)` per OFFLINE_PROTOCOL.md §6: verify with the engine (server mode), look up `(allowanceId, seq)`, then settle / duplicate / double spend. Journal ref for a settlement: `hex(allowanceId):seq`.
3. Overspend check: total settled for the allowance must not exceed its amount; if it would, treat as double spend.
4. Double spend per PAYMENTS.md §6: pay the vendor, fraud cover journal, freeze payer, call `onFraudDetected` (Habeeb's module; import it, and if it isn't merged yet, call a stub that logs).
5. Close per OFFLINE_PROTOCOL.md §8, and the release cron for allowances 7 days past expiry.
6. `getVendorSummary(userId, date)` for Habeeb's agent and `GET /v1/vendor/summary`.
7. Vendor phones also report how many tokens are still in their outbox at each sync; store `users.last_sync_pending_count` and `last_sync_at` (the nudges use it).

## Done when

- [ ] Test: load ₦2,000, pay ₦800 and ₦500 offline (engine), settle → payer reserved ₦700, vendor wallet ₦1,293.50 → in kobo `129_350` (after 0.5% fee)
- [ ] Test: uploading the same token from payer and vendor settles once
- [ ] Test: two different tokens with the same seq → `double_spend`, both vendors paid, payer frozen, `onFraudDetected` called once
- [ ] Test: close releases exactly `amount − settled`; a later token on that allowance is treated as fraud
- [ ] Test: tokens in random order settle to the same final balances
- [ ] `pnpm typecheck && pnpm test` pass

## Don't

- Don't re-implement any signature or decoding logic. Use `@kobo/engine`.
- Don't reject a valid token because the payer is short of money. Pay the vendor; cover it.
