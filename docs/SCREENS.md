# Screens

**Owner:** Fuhad (wallet), Habeeb (admin). Follows [DESIGN.md](DESIGN.md). Every route here is a static client page (WEB-1, WEB-2).

Each screen lists its route, what it shows, its states, its exact copy, and what it calls. "S" numbers are used in PRs and task files.

Common to every wallet screen:
- **Top bar:** back button (except home), title, `OfflinePill` on the right.
- **Bottom bar:** `Home`, `Pay` (students) or `Receive` (vendors), `Activity`, `Settings`. The avatar at the top right also opens Settings.
- **Offline pill states:** online: hidden. Offline with offline money: `Offline · ₦1,200 ready`. Offline without: `Offline`. Syncing: `Syncing…`.
- **Needs-data buttons:** when offline, buttons that need the network show `Needs data` and are disabled, never fail after a tap.
- **Loading:** skeleton blocks in `--mist`, never spinners longer than 300ms on their own.
- **Errors from the API:** the message from the API's `error.message` (already written for people), in a `--danger-soft` banner with `Try again`.

---

## Account

### S1 Register: `/app/register` (`?role=vendor` preselects vendor)
- Fields: `Your name`, `Phone number` (Nigerian format, `+234` prefix shown), `Matric number (optional)` (students only), `Business name` (vendors only), `Choose a 4-digit PIN`, `Repeat PIN`.
- Role picker at the top: two raised tiles `I'm a student` / `I'm a vendor`.
- Primary: `Create account`. Quiet: `I have an account` → S2.
- Errors: `phone_taken` → "That number already has an account. Log in instead." PINs differ → "The PINs don't match."
- Calls: `POST /v1/auth/register`, then device setup (S3) automatically.

### S2 Log in: `/app/login`
- Fields: phone, PIN (PinPad). Primary: `Log in`.
- Errors: wrong PIN → "That PIN isn't right. 3 tries left."; `pin_locked` → "Too many tries. Try again in 15 minutes."
- Calls: `POST /v1/auth/login`, then S3 if this browser has no device key.

### S3 Device setup (no route; runs after S1/S2)
- Full-screen: `Setting up this phone…` → generates the key, `POST /v1/devices`.
- Offline: "Connect to the internet once to set up this phone." with `Try again`.

## Student

### S4 Home: `/app`
- `Offline money` label, big `MoneyText` (e.g. `₦1,200`), `ready to spend offline · expires Fri 6pm`.
- Under it: `Wallet ₦1,700` small.
- Primary: `Pay` → S7. Secondary: `Top up` → S5. Quiet: `Load offline money` → S6.
- `Recent` list: last 5 payments: vendor name, amount, `StatusPill` (Paid offline / Waiting to sync / Settled).
- Empty (new user): a card "Add money to start. It takes a minute." with `Top up`.
- No offline money: the big number shows `₦0` and the primary becomes `Load offline money`.

### S5 Top up: `/app/topup`
- `Pay with a card`: chips `₦500 ₦1,000 ₦2,000 ₦5,000`, a custom field (₦100 to ₦50,000), primary `Top up ₦1,000`. Line: "You'll pay on Novac's secure page, then come back here."
- Back from Novac: "Checking your payment. This takes a few seconds." until the wallet goes up; a plain red banner if it failed. Never say money arrived before the wallet shows it.
- Label `Or send from your bank`. Card: bank name, account number (mono, copy button → "Copied"), account name.
- Line: "Send any amount from your bank app. It shows up here in a few seconds."
- Second card: `No data?` "Dial your bank's USSD code and transfer to this account number."
- Polls `GET /v1/me` every 5s while open; when the wallet goes up, a green banner: "₦3,000 added."
- Calls: `POST /v1/topups/card`, `POST /v1/topups/account`.

### S6 Load offline money: `/app/load`
- Shows the wallet balance and any current offline money.
- Amount chips `₦500 ₦1,000 ₦2,000 ₦5,000` and a custom field; max is the lower of ₦5,000 and the wallet.
- Line: "Offline money works with no data for 3 days. What's left goes back to your wallet."
- Primary: `Load ₦2,000`. If an old offline balance exists: the button says `Renew offline money` and closes the old one first (one tap).
- Calls: `POST /v1/allowances/:id/close` (if needed), `POST /v1/allowances`.

### S7 Pay, scan: `/app/pay/scan`
- `QrScan` full width. Line: "Scan the code on the vendor's phone."
- Camera denied: "Kobo needs your camera to scan. Allow it in your browser settings." + `Type the code instead` (opens a text field).
- On a valid request → S8 with `?r=<request text>`.

### S8 Pay, confirm: `/app/pay/confirm?r=…`
- `Paying` / vendor name big / amount big mono.
- Line: "From your offline money (₦1,200 left)."
- `PinPad`. Primary (auto on 4th digit): `Pay ₦800`.
- Errors from the engine: `not_enough_offline_money` → "You only have ₦400 offline. Load more when you have data."; `over_payment_limit` → "Offline payments are up to ₦2,000."; `already_paid_this_request` → "You already paid this. Ask the vendor for a new code."; `allowance_expired` → "Your offline money has expired. Renew it when you have data."
- On success: save state (WEB-5), then S9.

### S9 Pay, show code: `/app/pay/show`
- `Show this to Mama Tolu` / `QrShow` large / amount.
- Line: "Hold your screen steady until they see Paid."
- Primary: `Done` → S4. The payment appears in Recent as `Paid offline`.
- Screen brightness: request max brightness where the browser allows.

### S10 History: `/app/history`
- All payments, top-ups and offline money moves, grouped by day, with statuses.
- Tap a row → a sheet with details: amount, name, time, status explained in plain words.

## Vendor

### S11 Home: `/app` (vendor role)
- `Today` label, big `₦14,200`, `17 payments`.
- `Waiting to sync: 3` pill if the outbox isn't empty (tap → syncs now if online).
- Primary: `Receive` → S12. Secondary: `Cash out` → S16.
- Recent list of received payments with statuses.

### S12 Receive, amount: `/app/receive`
- `AmountPad`, big amount. Line under it: "You'll get ₦796 after the 0.5% fee."
- Primary: `Show code` (disabled under ₦50 or over ₦2,000, with a line saying why).

### S13 Receive, show request: `/app/receive/request?a=80000`
- `Ask them to scan this` / `QrShow` with the request / `₦800` / `Moremi Buttery`.
- Primary: `Scan their code` → S14. Quiet: `Change amount`.

### S14 Receive, scan: `/app/receive/scan`
- `QrScan`. Line: "Scan the code on their phone."
- Valid → S15 success. Invalid → S15 error.

### S15 Receive, result: `/app/receive/result`
- **Success:** `PaidScreen`: `₦800`, `from Tolu`, `Saved. It will sync when you're online.` (or `Settled` if online and synced instantly). Primary: `Next customer` → S12.
- **Error:** `ErrorScreen` with the plain message from [OFFLINE_PROTOCOL.md](OFFLINE_PROTOCOL.md) §7, and `Scan again`.

### S16 Bank and cash out: `/app/cashout`
- No bank yet: bank picker (search list from `GET /v1/banks`), account number, then the resolved name "Is this you? ADEBAYO TOLU" → `Save bank`.
- With bank: wallet `₦14,129`, `To GTBank ••42`, amount field (default the whole balance, or ₦200 in test mode, with the line "Kobo is in test mode, so each cash-out is ₦100 to ₦200."), primary `Cash out ₦14,129`.
- Payout list with `Pending` / `Sent` / `Failed, money returned` pills.
- Errors: `payout_too_small` → "The smallest cash-out is ₦500."

## Shared

### S17 Connect Telegram: `/app/telegram`
- Line: "Ask about your money and cash out from Telegram."
- Primary: `Get my code` → shows the 6-digit code big (mono) and `Open Telegram` link, with "This code works for 10 minutes."
- Linked: "Connected to Telegram" with `Disconnect`.

### S18 Settings: `/app/settings`
- Name, phone (read-only), role, `Log out` (asks first: "Log out of Kobo on this phone? Your offline money stays on this phone until it syncs." `Stay` focused / `Log out`).
- Logging out with unsynced tokens is blocked: "You have 3 payments that haven't synced. Connect to the internet first."

### S19 Frozen account (any screen)
- A full-width `--warn-soft` banner: "Your account is paused while we check a payment. Check Telegram or contact us." Pay, Load and Cash out are disabled.

## Admin (Habeeb)

### S20 Fraud cases: `/admin/fraud`
- Table of cases: time, payer name, amount at stake, suggested action, confidence, status. Filter: Open / Resolved.
- Not admin → "You don't have access to this page."

### S21 Fraud case: `/admin/fraud/case?id=…`
- Summary (the agent's), suggested action and confidence, `Likely innocent reason` if any.
- Evidence: both payments side by side (vendor, amount, time, seq), allowance, payer's recent activity.
- Actions: `Unfreeze` (secondary) and `Keep frozen` (secondary), a required note field. No primary button: both are serious choices.

### S22 Ledger check: `/admin/ledger`
- Runs `GET /v1/admin/ledger-check` and shows green "All balanced" or the list of problems.
