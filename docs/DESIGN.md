# Design

**Owner:** Fuhad. Code: `apps/web`.

## 1. Feel

Kobo should feel **calm, certain and fast**. Paying offline is new to people, so the UI has to remove doubt: big amounts, one action per screen, and an unmistakable **Paid ✓**.

| Token | Value |
|---|---|
| Primary | Deep green `#0B6E4F` (money, trust) |
| Accent | Warm yellow `#F2C14E` (campus, energy) |
| Ink | `#111418` on `#FAFAF7` |
| Danger | `#C0392B` |
| Font | Inter or "Plus Jakarta Sans", numbers in tabular figures |
| Radius | 16px cards, full-round buttons |
| Touch targets | 48px minimum; most users pay with one thumb while standing |

Offline must be visible but not scary: a small pill at the top, **Offline · ₦1,200 ready**, instead of an error banner.

## 2. Screens

### Student

| Screen | Contents |
|---|---|
| Sign up / log in | Name, phone, matric (optional), 4-digit PIN, role picker |
| Home | Big offline balance ("ready to spend offline"), wallet balance below, **Pay** button, **Top up**, last 5 payments |
| Top up | The user's Novac virtual account (bank, number, name) with a copy button; "money shows up in a few seconds" |
| Load offline money | Slider ₦500–₦5,000, "Load"; explains it works without data for 3 days |
| Pay: scan | Camera, scanning the vendor's request QR |
| Pay: confirm | Vendor name, amount, **Confirm with PIN** |
| Pay: show code | Large QR, "Show this to {vendor}", amount, then **Done** |
| History | Every payment with status: Paid offline · Settled · Waiting to sync |

### Vendor

| Screen | Contents |
|---|---|
| Home | Today's sales, waiting-to-sync count, **Receive** button, **Cash out** |
| Receive: amount | Number pad, **Show code** |
| Receive: show request | Large QR with the amount, then **Scan payment** |
| Receive: scan | Camera, scanning the payer's token |
| Receive: result | Full-screen green **Paid ✓ ₦800** with a sound and a vibration, or a red reason in plain words ("This code was already used here") |
| Bank and cash out | Set bank details, cash out, payout history |
| Connect Telegram | Code and bot link |

### Admin (Habeeb)

`/admin/fraud`: list of cases, the agent's summary, evidence, and Resolve buttons.

## 3. The landing page

Route `/` (`app/page.tsx`) in the same Next.js app, statically rendered. One page, fast, works offline after first visit.

1. **Hero:** "Pay without data." Subline: "Kobo works with no network. Top up once, pay anywhere on campus, even in airplane mode." Buttons: **Get Kobo** (opens the app) and **For vendors**.
2. **The 3 steps** with simple illustrations: Top up → Pay offline → It settles.
3. **A live demo strip:** an animation of two phones in airplane mode exchanging QR codes.
4. **For vendors:** "Get paid even when the network is down. Cash out to your bank daily. Ask our Telegram assistant in Pidgin."
5. **Safe by design:** signed payments, capped offline money, double-spenders caught. Powered by Novac.
6. **Footer:** GDG OAU Builders Jam 2026, team names.

## 4. Offline behaviour

- Follow the Next.js offline rules in [ARCHITECTURE.md](ARCHITECTURE.md) §7: every wallet page is a static client page.
- The service worker (Serwist) precaches the app shell, fonts, icons and the issuer public key. After the first visit, every screen except top-up and cash-out works offline.
- Screens that need the network show "Needs data" on the button instead of failing after a tap.
- A sync worker uploads the outbox (vendor) and spent log (payer) whenever `navigator.onLine` turns true and every 30 seconds while online.
