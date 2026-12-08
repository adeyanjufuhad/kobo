# TASK-03: Novac top-ups and webhooks

**For:** David · **Branch:** `david/task-03-novac-topups` · **Day:** Fri 11 · **Depends on:** TASK-02, Novac test keys · **Milestone A depends on this**

## Read first

- [PAYMENTS.md](../PAYMENTS.md) §3, all of it
- Novac docs: virtual accounts (introduction, create, bank list, lookup by reference), webhooks, and Custom Checkout's bank transfer and USSD pages. Start from <https://developer.novacpayment.com/llms.txt>.

## Goal

Each user gets a Novac virtual account. When money lands in it (test mode), the user's Kobo wallet goes up within seconds.

## Build

```
apps/api/src/modules/payments/
  novac.ts        the only file that calls Novac: createVirtualAccount, getVirtualAccount,
                  verifyWebhookSignature, fetchTransaction (if Novac has it), unit conversion
  routes.ts       POST /v1/topups/account, POST /v1/webhooks/novac
  service.ts      handleNovacEvent
apps/api/src/db/schema.ts   virtual_accounts, novac_events
apps/api/test/novac.test.ts  uses recorded test-mode payloads in test/fixtures/novac/
```

## Steps

1. Read the Novac pages. Fill in the reference table in PAYMENTS.md §3 **in this PR** with what you confirmed.
2. `POST /v1/topups/account`: return the user's virtual account; create it with Novac the first time and store it.
3. Webhook: check the signature → store raw event in `novac_events` (unique on Novac's reference) → if it's a successful funding of a known virtual account, re-fetch from Novac if possible → `postJournal('topup', novacRef, …)`.
4. Always return `200` quickly for events we've already seen or don't care about.
5. Record real test-mode webhook payloads as fixtures (remove anything secret) and test against them.
6. Fallback for the demo if virtual accounts are slow to approve: Custom Checkout bank transfer or USSD for a one-off top-up, same webhook path.

## Done when

- [ ] PAYMENTS.md §3 reference table filled in with confirmed values
- [ ] A test-mode transfer to a user's virtual account shows in `/v1/me` within 10 seconds
- [ ] Replaying the same webhook 3 times credits once (test)
- [ ] A webhook with a bad signature returns `401` and posts nothing (test)
- [ ] No Novac call exists outside `novac.ts` (grep)
- [ ] `pnpm typecheck && pnpm test` pass

## Don't

- Don't guess Novac field names. If the docs are unclear, make a test-mode call and record the response.
- Don't use live keys.
