# Demo

**Owner:** Fuhad runs it; David drives the vendor phone; Habeeb drives the laptop (bot, admin).
**Length:** 5 minutes plus questions. Rehearse at least three times with a timer.

---

## 1. What judges must see

1. A real payment with **both phones in airplane mode**.
2. Money arriving for real (Novac test mode) and leaving to a bank (Novac test payout).
3. The cheat being caught: a staged double spend, the honest vendor paid, the cheater frozen, the fraud agent's summary.
4. The Telegram assistant answering a real question and drafting a cash-out that only a button confirms.

## 2. Setup (night before)

- Seed production with `DEMO_SEED=1 DEMO_PIN=<4 digits> pnpm --filter api db:seed` (with `DATABASE_URL` set to production; running it again changes nothing):
  - Tolu Adebayo (student, phone A, `+2348100000001`), wallet ₦5,000.
  - Mama Tolu's Buttery (vendor, phone B, `+2348100000002`), bank set, 9 settled payments today (₦14,200, ₦14,129 after fees) so `/today` has a real day and the ₦5,000 cash-out at 4:10 is possible.
  - Seun's Printing (vendor, phone C or the laptop browser, `+2348100000003`), bank set.
  - Kemi Ade (student, `+2348100000004`), wallet ₦2,000, for the staged double spend.
  - Kobo Admin (`+2348100000005`) for Habeeb.
  - Everyone's PIN is `DEMO_PIN`. Seed the night before: the 9 payments count as "today" on the day the seed runs.
- Phone A: Kobo installed to home screen, PIN set, Telegram linked.
- Phone B: Kobo installed, signed in as the vendor.
- Laptop: admin fraud list open, Telegram Web open, projector mirrored.
- Prepare a cloned "cheater" state on a third browser profile for the double spend (§4) because a real double spend needs the same device state on two screens.
- Charge everything. Bring a power bank and a hotspot.

## 3. Run sheet

| Time | Who | Action | Say |
|---|---|---|---|
| 0:00 | Fuhad | Landing page on the projector | "At the buttery the network drops and transfers hang. Cash runs out. Kobo lets you pay with no network at all." |
| 0:30 | Fuhad | Phone A: top up via the Novac account details; show the credit landing | "Money comes in through Novac." |
| 1:00 | Fuhad | Load ₦2,000 offline money | "This phone now holds ₦2,000 signed by Kobo." |
| 1:20 | David + Fuhad | Both phones to airplane mode; hold them up | "No data, no Wi-Fi." |
| 1:40 | David | Phone B: request ₦800 → QR | |
| 1:50 | Fuhad | Phone A: scan, confirm with PIN, show QR | |
| 2:05 | David | Phone B scans: "Paid ₦800" | "Checked on the phone, with no network, in two seconds." |
| 2:20 | David | Airplane mode off on B; summary shows settled | "When either phone sees the internet, it settles." |
| 2:40 | Habeeb | Laptop: staged double spend uploads; admin shows the case; Telegram shows the frozen message | "Someone tried to spend the same money twice. Both vendors still got paid, Kobo covered it, the account is paused, and our review agent wrote this summary." |
| 3:30 | Habeeb | Telegram: "how much did I spend this week?" then "cash out ₦5,000" → Confirm button | "The assistant can read and draft. It can't move money without your tap." |
| 4:10 | David | Cash-out lands in Novac test dashboard | "Vendors cash out to any bank through Novac." |
| 4:30 | Fuhad | Close | "Kobo works where the network doesn't. OAU first, then every campus with a slow network." |

## 4. Staged double spend

Done on purpose so it is reliable:

1. A real phone can't copy its payer state (the keys stay in IndexedDB), so we use a separate **demo cheater** profile on the laptop: a `/dev/cheat` page (only when `NEXT_PUBLIC_DEMO=1`) that loads an allowance, makes token seq 1 for Mama Tolu, then rolls state back and makes a second seq 1 for Seun.
2. Both tokens are uploaded by tapping "Sync" on each vendor screen.
   **Amounts:** load the cheater's whole ₦2,000 and have each vendor request ₦2,000, so Kobo really covers ₦2,000. With smaller amounts the cheater's own money can pay both, and "Kobo covered it" isn't true (Admin shows ₦0 by Kobo).
3. Expected: two `settled`/`double_spend` results, both vendors paid, cheater frozen, fraud case opened, the review appears within a minute.

The `/dev/cheat` page is excluded from production builds unless `NEXT_PUBLIC_DEMO=1`, and it says on screen that it is a demo tool. The public site is built without it, so run a demo build on the laptop with `API_URL` and `NEXT_PUBLIC_ISSUER_PUBLIC_KEY` set to the live API's, and log the cheater in there. After a rehearsal, unfreeze the cheater at `/admin/fraud` and top the wallet back up to ₦2,000.

## 5. Fallbacks

| If | Then |
|---|---|
| Camera won't focus on the projector light | Move phones out of the beam; use the "Enter code" fallback (paste the token text, shown under the QR) |
| Novac test top-up is slow | Show a top-up done earlier in history; say it's test mode |
| Groq rate-limited | Commands still work (`/balance`, `/today`); show those |
| Venue Wi-Fi down | Hotspot from a phone; the offline part needs no network anyway |
| Production broken | Promote the `demo-v1` deploy |
| Everything broken | 90-second recorded video on the laptop desktop (record it Sunday) |

## 6. Likely judge questions

| Question | Short answer |
|---|---|
| What stops someone paying twice offline? | Each payment is numbered and signed. We catch reuse at sync, pay both vendors, cover the loss, freeze the account. The most at risk is ₦5,000 per phone for 72 hours. |
| Why not USSD? | USSD needs the network too. Our payments need none. |
| Where's the money held? | In Kobo's Novac-backed account; every kobo is in a double-entry ledger that always sums to zero. |
| How do you make money? | 0.5% vendor fee on settled payments; students pay nothing. |
| Is the AI safe with money? | It has no tool that moves money. It can only read and draft; a person confirms. |
| What does the AI cost? | Groq free tier; we measured our usage (see AI_LAYER.md). |
| What if a phone is lost? | PIN-locked, capped, and expires. Unspent money returns to the wallet after expiry. |
| How does it scale beyond OAU? | Nothing is OAU-specific except the copy. Any campus, market or estate with weak signal. |

## 7. Pitch slides (max 6)

1. Problem: a photo of a buttery queue and "Network: none".
2. Kobo in one line + the two phones in airplane mode.
3. How it works: load, pay, settle (the three steps from the landing page).
4. Safety: the double-spend story in four boxes.
5. Agents: assistant, fraud review, nudges, and what they can't do.
6. Business: fee, campus rollout, ask.
