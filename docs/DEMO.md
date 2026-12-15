# Demo

**Owner:** Fuhad runs it; David drives the vendor phone; Habeeb drives the laptop (bot, admin).
**Length:** 5 minutes plus questions. Rehearse at least three times with a timer.

> **Film the video before the switch to live keys** ([DEPLOY.md](DEPLOY.md) §5.1). This script uses the seeded demo accounts, Novac's test card and a test cash-out. After the switch the live app starts with an empty database, every top-up is real money, and cash-outs are paused until Novac approves our server's IP. For a demo after the switch, sign up fresh accounts and use small amounts: top up ₦500, load ₦200, pay ₦100.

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
| 0:30 | Fuhad | Phone A: **Top up ₦1,000**, pay on Novac's page with the test card (README, "Try a Novac payment"); show the credit landing | "Money comes in through Novac." |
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

## 8. Demo video

Target length: **3 minutes**. Record at 1080p with clear narration and both phones visible when switching to airplane mode and scanning QR codes.

Each Telegram account links to only one Kobo account, so use two separate Telegram accounts during filming: one linked to **Mama Tolu's Buttery**, and a second linked to **Kemi**.

### 3-minute shot list

| Time | What is on screen | Exact words to say | Who does it |
| --- | --- | --- | --- |
| 0:00-0:20 | Landing page at `https://kobo-vert.vercel.app`, then a quick shot of two phones side by side. | "On the OAU campus, students have money in the bank and still can't pay for lunch. Data runs out, the network drops in hostels and lecture halls, and vendors hate waiting on pending transfers. We built Kobo, a campus wallet that works in airplane mode." | Fuhad |
| 0:20-0:40 | Phone A (Tolu) on `/app/topup`: tap **Top up ₦1,000**, pay on Novac's page with the published test card, and come back to Kobo showing **₦1,000 added.** Cut the typing and the wait. | "Money enters Kobo through Novac. Tolu pays on Novac's own page, in test mode, so Kobo never sees the card. The wallet goes up only when Novac's webhook confirms the payment, and our double-entry ledger records it once." | Fuhad |
| 0:40-0:55 | Phone A on `/app/load`. Tolu picks ₦2,000, taps **Load**, and returns to Home showing ₦2,000 offline money ready for 3 days. | "While online, Tolu loads ₦2,000 onto the phone as offline money. Kobo signs a 72-hour allowance to this device key, capped at ₦5,000 total and ₦2,000 per payment." | Fuhad |
| 0:55-1:35 | Pull down quick settings on Phone A and Phone B (Mama Tolu's Buttery) to turn on airplane mode on both phones. Phone B opens **Receive**, enters ₦800, and shows the request QR. Phone A scans it, checks Mama Tolu's Buttery and ₦800, enters the PIN, and shows the payment QR. Phone B scans it and shows the green **Paid ₦800** screen. | "Now both phones go into airplane mode. No data, no Wi-Fi. Mama Tolu types ₦800 and shows her code. Tolu scans, confirms with a 4-digit PIN, and shows a signed payment code. Mama Tolu scans it and her phone checks both signatures locally with no network. Paid ₦800, in seconds." | David (Phone B) and Fuhad (Phone A, narrating) |
| 1:35-1:55 | Turn airplane mode off on Phone B. Tap sync or wait a moment as the waiting payment switches to **Settled** and Mama Tolu's wallet rises by ₦796. | "As soon as either phone gets signal again, the payment uploads and settles on its own. Mama Tolu gets ₦796 after Kobo's 0.5% vendor fee. Students pay nothing." | David (Phone B, narrating) |
| 1:55-2:25 | Laptop showing the demo-only `/dev/cheat` build signed in as Kemi spending the same ₦2,000 twice (at Mama Tolu's Buttery and Seun's Printing), then syncing both. Switch to `/admin/fraud` showing the open case, both payments side by side, Kobo covering ₦2,000, and the AI review summary. Show Kemi's Telegram account receiving the paused message, and Kemi's home screen with the paused notice and disabled Pay button. | "What if someone cheats offline? Here Kemi spends the same ₦2,000 twice at two vendors. At sync, Kobo catches the duplicate sequence number immediately. Both honest vendors still get paid, Kobo covers the shortfall, Kemi's account pauses automatically, and our fraud review agent writes this summary for a human admin to decide." | Habeeb |
| 2:25-2:50 | Switch to Mama Tolu's Telegram account (the second Telegram account). Send `how much did I make today?` and show the assistant's reply with today's sales. Send `cash out ₦500`, show the draft with **Confirm** and **Cancel** buttons, tap **Confirm**, and show the cash-out recorded for Novac test payout. | "Vendors also manage their money on Telegram. Mama Tolu asks, 'how much did I make today?' and the assistant reads today's sales with a tool. When she asks to cash out ₦500, the model can only create a draft. It never moves money on its own. Her tap on Confirm sends the payout through Novac." | Habeeb |
| 2:50-3:00 | Back to `https://kobo-vert.vercel.app` with both phones held beside the screen. | "Kobo works where the network doesn't. You pay offline by QR and settle through Novac when you're back online. Built for OAU, ready for any campus." | Fuhad |

### Checklist before filming

- [ ] Make three or four small live payments to Mama Tolu's Buttery on the day of filming, so "how much did I make today?" has a real answer. Seeding again doesn't help: it changes nothing after the first run, and the 9 seeded payments only counted as today on the day they were seeded.
- [ ] Open `/admin/ledger` as Kobo Admin and confirm it shows **All balanced**.
- [ ] Confirm Kemi is unfrozen with a ₦2,000 wallet balance, Tolu has wallet funds ready, and Mama Tolu's bank account is saved.
- [ ] Do one ₦1,000 card top-up as Tolu on Phone A with Novac's test card and time it. On 15 December Novac confirmed the payment 37 seconds after its page was opened, so plan to cut the wait in the edit.
- [ ] Do one ₦500 cash-out and see it reach Novac's test dashboard. Our Novac test balance was ₦1,000 on 15 December, so a bigger cash-out may be refused.
- [ ] Link two separate Telegram accounts before recording: Account 1 linked to **Mama Tolu's Buttery**, Account 2 linked to **Kemi** (one Telegram account links to only one Kobo account).
- [ ] Install Kobo on Phone A (Tolu) and Phone B (Mama Tolu's Buttery), open each once while online so the service worker caches every screen, turn on Do Not Disturb, and raise screen brightness so QR codes scan cleanly on camera.
- [ ] On the laptop, open four clean windows or tabs: `https://kobo-vert.vercel.app`, the local `NEXT_PUBLIC_DEMO=1` build signed in as Kemi at `/dev/cheat` (plus Seun's Printing for syncing the second token), `/admin/fraud` signed in as Kobo Admin, and both Telegram chats.
- [ ] Check every browser tab, phone screen, and notification tray so no real phone numbers, PINs, API keys, or personal chats appear in the recording.
- [ ] Test the microphone, screen capture at 1080p, and phone camera framing so airplane-mode icons and QR screens are sharp and readable.
- [ ] Do one timed rehearsal from 0:00 to 3:00 before the final take.
