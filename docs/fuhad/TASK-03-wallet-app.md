# TASK-03: Wallet app, pay and receive offline

**Owner:** Fuhad · **Branch:** `fuhad/task-03-wallet-app` · **PR title:** `TASK-03: Wallet app, pay and receive offline`
**Size:** XL (2 days). Split into two PRs if it grows: **03a** account, home, top-up, load, student pay; **03b** vendor receive, sync, history, cash-out, settings.
**Starts after:** Fuhad TASK-02 · **Needs (mock until merged):** David TASK-01 (auth), TASK-03 (top-up account), TASK-04 (allowances, settlements), TASK-05 (payouts)
**Runs in parallel with:** David TASK-02 to 04, Habeeb TASK-02/03

## 0. Read this first

1. [SCREENS.md](../SCREENS.md) S1 to S19: routes, copy, states. This is the spec for every screen.
2. [DESIGN.md](../DESIGN.md) §2 to §10 and RULES.md UI-1 to UI-12, TEXT-1 to TEXT-4.
3. [OFFLINE_PROTOCOL.md](../OFFLINE_PROTOCOL.md) §6 and §7 (payer and vendor phone), WEB-5.
4. [ARCHITECTURE.md](../ARCHITECTURE.md) §5 (flows) and §7 (Next.js offline rules), RULES.md WEB-1 to WEB-6.
5. [API.md](../API.md) for every call you make.

## The idea in one paragraph

The wallet is a static, client-only Next.js app at `/app` that keeps working with no network. Students top up, load offline money, scan a vendor's QR, confirm with their PIN and show a payment QR. Vendors type an amount, show a request QR, scan the student's code and see **Paid** in two seconds, all offline. Everything the phone needs (keys, offline money, sent and received payments) lives in IndexedDB; a sync worker uploads payments whenever either phone is online. The app never signs or checks anything itself: it calls the engine.

## 1. Files you own (and the only files you change)

```
apps/web/
  lib/api.ts            typed fetch wrapper: base "/api/v1", JWT header, zod-parsed responses, ApiError with code + message
  lib/session.ts        JWT and user in IndexedDB; useSession() hook; logout()
  lib/store.ts          IndexedDB via `idb`: database "kobo", stores below
  lib/device.ts         ensureDevice(): make key pair once, POST /v1/devices, store deviceId
  lib/sync.ts           startSync(): uploads spentLog + outbox on "online", on visibility, and every 30s while online
  lib/online.ts         useOnline() hook (navigator.onLine + failed-fetch fallback)
  lib/mock-api.ts       MSW handlers matching API.md, used when NEXT_PUBLIC_MOCK_API=1
  app/app/layout.tsx    "use client": session gate, TopBar, OfflinePill, FrozenBanner, starts sync
  app/app/**/page.tsx   every route in SCREENS.md S1–S18 (all "use client")
  components/ui/        Button, Card, MoneyText, StatusPill, OfflinePill, AmountPad, PinPad, Dialog, Icon, Skeleton, Banner
  components/wallet/    QrShow, QrScan, PaidScreen, ErrorScreen, BalanceCard, TxList, FrozenBanner, TopBar
  **/*.test.tsx         colocated tests
```

The admin pages (`app/admin/**`) belong to Habeeb. Don't touch `packages/*` here; if the engine needs a change, make a small PR on TASK-02's files.

IndexedDB stores (`lib/store.ts`, version 1):

| Store | Key | Value |
|---|---|---|
| `session` | `"current"` | `{ token, user }` |
| `keys` | `"device"` | `{ deviceId, privateKey, publicKey }` (Uint8Array or non-extractable CryptoKey, SECURITY.md T13) |
| `allowances` | `allowanceId` | `PayerState` |
| `outbox` | `token` | `{ token, receivedAt, amountKobo, payerHint, status: "waiting" \| "settled" \| "rejected", reason? }` |
| `received` | `"${allowanceId}:${seq}"` | `true` |
| `cache` | e.g. `"me"`, `"transactions"`, `"vendorSummary"` | last good API response, for offline display |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c fuhad/task-03-wallet-app
pnpm --filter web add idb qrcode @zxing/browser @hugeicons/react @hugeicons/core-free-icons
pnpm --filter web add -D msw fake-indexeddb @testing-library/react @testing-library/user-event
```

QR libraries: `qrcode` to draw (error correction M, margin 4); `@zxing/browser` to scan (use the native `BarcodeDetector` first when the browser has it, zxing otherwise).

## 3. Account and device (S1–S3)

1. `lib/api.ts`, `lib/session.ts`, `lib/store.ts`.
2. S1 Register and S2 Log in exactly as SCREENS.md, using PinPad.
3. After either: `ensureDevice()` (S3). Offline → the S3 message and `Try again`.
4. Layout gate: no session → `/app/login`; session → children.

**Check:** register, reload, still signed in; log out returns to login; offline device setup shows the message.

## 4. Student: home, top-up, load (S4–S6, S10)

1. S4 Home reads `GET /v1/me` (cached in `cache.me` for offline) and the local `PayerState` (offline money left = `amountKobo − cumulativeKobo`).
2. S5 Top up: `POST /v1/topups/account`, shows bank, number (tap to copy), name; polls `/v1/me` every 5s while open to show "₦3,000 arrived" when the balance rises.
3. S6 Load: AmountPad (₦500 steps up to ₦5,000), then:
   - no open allowance → `POST /v1/allowances`
   - open allowance → `POST /v1/allowances/:id/close` with the `spentLog`, then `POST /v1/allowances` (one tap, two calls; SCREENS.md S6 copy)
   - store with `newPayerState(allowance)`.
4. S10 History: `GET /v1/transactions` merged with local `spentLog` entries not yet settled (shown as `Waiting to sync`).

**Check:** with mock API, load ₦2,000 → home shows `₦2,000 ready`.

## 5. Student pay (S7–S9)

1. S7 Scan: QrScan; on read, `decodeRequest` to check it's a Kobo request (else "That isn't a Kobo code"); navigate to `/app/pay/confirm?r=<requestText>`.
2. S8 Confirm: vendor name, amount, PinPad. PIN is checked locally against a hash saved at login (`argon2` isn't available in the browser: store `sha256(pin + userId)` in `session`; this guards the phone only, the server never sees it).
3. On PIN OK, follow WEB-5 exactly:
   ```ts
   const result = createPaymentToken(state, requestText, privateKey, nowSeconds());
   if (!result.ok) return showError(result.error);       // plain words per SCREENS.md S8
   await store.put("allowances", result.state);         // must finish first
   router.replace("/app/pay/show");                      // token passed via in-memory store, not the URL
   ```
4. S9 Show: QrShow with the token, `₦800 to Mama Tolu`, brightness hint, `Done` → home.

**Check:** a test with a delayed IndexedDB write proves the QR is not rendered until the write resolves.

## 6. Vendor receive (S11–S15)

1. S11 Home: today's total (`GET /v1/vendor/summary`, cached) plus local waiting items; primary `Receive`.
2. S12 Amount: AmountPad ₦50 to ₦2,000.
3. S13 Request: `createRequest({ vendorId, vendorName: businessName, amountKobo, requestId: random(8), now })`; QrShow; secondary `Scan their code` → S14 with the request kept in memory.
4. S14 Scan: QrScan → `verifyPaymentToken(text, { mode: "vendor", issuerPublicKey, now, vendorId, pendingRequest, hasSeen })`.
5. OK → one IndexedDB transaction writes `outbox` + `received` → S15 PaidScreen (check draw, count-up, sound, 200ms vibration, `role="status"`). Fail → ErrorScreen with the plain words from OFFLINE_PROTOCOL.md §7.
6. `Next customer` → S12.

## 7. Sync (lib/sync.ts)

- Collect: every token in any `PayerState.spentLog` whose seq isn't in `syncedSeqs`, plus every `outbox` item with `status: "waiting"`.
- `POST /v1/settlements` in batches of 50 with `X-Kobo-Pending-Count`.
- Map results: `settled` / `duplicate` → mark synced/settled; `double_spend` → mark settled for the vendor (they're paid, MONEY-7); `invalid` → `rejected` with reason.
- Then refresh `cache.me` and transactions. Never throws to the UI; OfflinePill shows `Syncing…` while running.

## 8. Cash-out, Telegram link, settings, frozen (S16–S19)

- S16: bank form (`GET /v1/banks`, `PUT /v1/vendor/bank`), cash-out with AmountPad and a fresh `Idempotency-Key` per attempt kept until success, payouts list.
- S17: `POST /v1/bot/link-code`, shows the code and an `Open Telegram` button with `botUrl`.
- S18: name, phone, `Log out`, `Remove this phone` (settles first, then deletes keys).
- S19: if `user.frozen`, show the banner and disable Pay, Load, Cash out.

## 9. Dev helpers

When `process.env.NODE_ENV !== "production"` or `NEXT_PUBLIC_DEMO=1`: QrShow shows a `Copy code` button and QrScan shows `Paste code`. Expose `window.__koboTestScan(text)` only when `NODE_ENV === "test"` (TESTING.md §6).

## 10. Tests

| Test | Proves |
|---|---|
| `pay-confirm.test.tsx` | QR not shown before the state write resolves; `not_enough_offline_money` shows the message, no token stored |
| `receive-scan.test.tsx` | valid token → PaidScreen; same token again → "This code was already used here"; each VerifyError → its sentence |
| `sync.test.ts` | maps every result status; batches of 50; sends pending count header; survives a network error |
| `store.test.ts` (fake-indexeddb) | outbox + received written in one transaction |
| `money-text.test.tsx` | formats, never wraps (has `white-space: nowrap`) |
| `offline-pill.test.tsx` | the four states |

## Done means

- [x] Every screen S1–S19 matches SCREENS.md copy and states
- [x] Two browser profiles, both offline: vendor requests ₦800, student pays, vendor sees **Paid** (dev paste path)
- [x] Reload both while offline: balances, history and outbox still there (with the server stopped the service worker served every `/app` page, and Home rebuilt from IndexedDB: `Offline · ₦1,200 ready`)
- [x] Back online: payment shows **Settled** on both (real API after David TASK-04, mocked before)
- [x] Paying more than the offline money left shows the error and makes no token
- [x] Same token scanned twice → "This code was already used here"
- [x] 360px wide with no sideways scroll; touch targets ≥ 48px; keyboard works
- [x] `next build` shows every `/app/...` route as static; no Server Actions, middleware or server fetching in `app/app/` (WEB-1, WEB-2)
- [ ] Tests above pass; `pnpm check` green; README status + CHANGELOG updated; screenshots of S4, S9, S13, S15 in the PR

## Don't

- Don't show the QR before the payer state is saved (WEB-5).
- Don't put signing or checking logic in the app; call the engine.
- Don't put tokens in URLs (they'd end up in history and logs); requests are fine (they're not secret and they're short-lived).
- Don't add new colours, fonts or icons (UI-2, UI-3, UI-6).
