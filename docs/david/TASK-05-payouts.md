# TASK-05: Payouts and vendor endpoints

**For:** David · **Branch:** `david/task-05-payouts` · **Day:** Sun 13 · **Depends on:** TASK-03, TASK-04

## Read first

- [PAYMENTS.md](../PAYMENTS.md) §3 and §7
- Novac docs: payouts introduction, initiate a transfer, retrieve payout banks

## Goal

Vendors save their bank details and cash out to their bank through Novac. The bot's **Confirm** button uses the same function.

## Build

```
apps/api/src/modules/payouts/
  routes.ts     PUT /v1/vendor/bank, POST /v1/payouts, GET /v1/payouts/:id, GET /v1/banks
  service.ts    requestPayout, handlePayoutEvent, pollPendingPayouts
apps/api/src/modules/payments/novac.ts   add listPayoutBanks, resolveAccountName (if Novac has it), initiateTransfer, getTransfer
apps/api/src/db/schema.ts   payouts; users.bank_code, bank_account_number, bank_account_name
apps/api/test/payouts.test.ts   Novac mocked
```

## Steps

1. `GET /v1/banks` from Novac's payout bank list (cache for a day).
2. `PUT /v1/vendor/bank`: save, and resolve the account name if Novac supports it.
3. `requestPayout` per PAYMENTS.md §7; our payout id is the Novac reference.
4. Final status from the webhook, or a cron that polls pending payouts every 5 minutes. Post `succeeded` or `failed` journals.
5. Update the PAYMENTS.md §3 reference table with the transfer fields you confirmed.

## Done when

- [ ] A vendor with ₦5,000 cashes out ₦4,000 in test mode and sees `succeeded`
- [ ] Test: a failed transfer puts the money back in the wallet exactly once
- [ ] Test: cashing out more than the balance or under ₦500 is refused
- [ ] Test: a frozen vendor can't cash out
- [ ] `requestPayout` is exported for Habeeb's bot
- [ ] `pnpm typecheck && pnpm test` pass
