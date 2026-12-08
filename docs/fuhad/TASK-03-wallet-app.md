# TASK-03: Wallet app, pay and receive offline

**For:** Fuhad · **Branch:** `fuhad/task-03-wallet-app` (split into two PRs if it gets big: student, then vendor) · **Days:** Thu 10 – Fri 11 · **Depends on:** TASK-02; David's TASK-01 for login (mock it until then)

## Read first

- [DESIGN.md](../DESIGN.md) §1, §2 and §4
- [OFFLINE_PROTOCOL.md](../OFFLINE_PROTOCOL.md) §4 and §5
- [ARCHITECTURE.md](../ARCHITECTURE.md) §4 for the endpoints you call, and §7 for the Next.js offline rules (read before writing any page)

## Goal

Every student and vendor screen in DESIGN.md §2, working end to end with the engine. Offline pay and receive must work with the network off on both sides.

## Build

```
apps/web/
  lib/api.ts          typed client calling /api/v1/... using @kobo/shared schemas; adds the JWT
  lib/store.ts        IndexedDB (idb): device keys, payer state, vendor outbox, received set
  lib/sync.ts         uploads spent log + outbox to POST /v1/settlements when online
  lib/device.ts       first-login key generation and POST /v1/devices
  app/app/            all "use client", all static:
    layout.tsx        session provider, offline pill, sync worker start
    page.tsx          home (student or vendor by role)
    login/, register/, topup/, load/, history/, bank/, telegram/
    pay/scan/, pay/confirm/, pay/show/          pass data via query string or in-memory state, not dynamic segments
    receive/amount/, receive/request/, receive/scan/, receive/result/
  components/         AmountPad, QrShow, QrScan, BalanceCard, StatusPill, PaidScreen
```

## Steps

1. Auth screens and session (JWT in IndexedDB). Use a mock API module until David's TASK-01 lands.
2. Device keys on first login; store private key in IndexedDB; register the public key.
3. Home, top-up (shows the virtual account from `/v1/topups/account`), load offline money (`/v1/allowances`).
4. **Student pay:** scan request → confirm with PIN → `createPaymentToken` → **save state** → show QR.
5. **Vendor receive:** amount → show request QR → scan token → `verifyPaymentToken` → save to outbox → full-screen **Paid ✓** (sound + vibration) or a plain-words error for each code.
6. Sync worker per DESIGN.md §4. Show each payment's status: Paid offline · Waiting to sync · Settled.
7. Dev mode: show QR text with **Copy** and a **Paste code** button so it can be tested in two browser profiles ([DEVELOPMENT.md](../DEVELOPMENT.md)).

## Done when

- [ ] In two browser profiles, both offline: vendor requests ₦800, student pays, vendor sees **Paid ✓**
- [ ] Reload both tabs while offline: balances, history and the outbox are still there
- [ ] Back online: the payment syncs and shows **Settled** on both sides (needs David's TASK-04; until then, a mocked `/v1/settlements`)
- [ ] Paying more than the allowance shows a clear error and makes no token
- [ ] Scanning the same token twice on the vendor shows "This code was already used here"
- [ ] Works at 360px wide; all buttons ≥ 48px
- [ ] `next build` shows every `/app/...` route as static (`○`), with no Server Actions, middleware or server data fetching in `app/app/`

## Don't

- Don't show the QR before the new payer state is saved.
- Don't put any signing or checking logic in the app. Call the engine.
