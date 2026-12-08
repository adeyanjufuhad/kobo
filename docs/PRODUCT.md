# Product

**Owner:** Fuhad
**Status:** agreed 8 December 2026. Change it here first if the product changes.

This doc says what Kobo is, who it's for, what we're building this week and what we're not. Every other doc builds on it. The live demo has its own doc: [DEMO.md](DEMO.md).

---

## 1. The problem

On OAU campus, small payments fail all the time, for reasons that have nothing to do with whether the student has money:

| What goes wrong | What it looks like at the counter |
|---|---|
| **Data runs out.** | A student with ₦20,000 in the bank can't pay for ₦800 of rice because their data finished this morning. |
| **The network drops.** | Lecture theatres, hostel corners, basements, and whole areas during power outages when towers go down. The transfer spins on "pending". |
| **Transfers are slow or fake.** | Vendors wait for an alert that comes 20 minutes later, or is a screenshot of a transfer that never happened. |
| **Cash is scarce.** | POS agents charge a fee to give cash. Students don't carry it. Vendors can't give change. |

The result is the line every vendor knows: *"Abeg, I'll send it later."* Vendors lose money and time. Students lose dignity. Every payment app assumes you are online, and on campus you often aren't.

## 2. The idea

Kobo is a campus wallet that **works with no data and no network**.

1. **Top up while online.** Fund your Kobo wallet from any Nigerian bank through **Novac**: a transfer to your own Kobo account number, or USSD, which works without data.
2. **Load offline money.** Move up to ₦5,000 from your wallet onto your phone as an *offline allowance*. The Kobo server signs it so other phones can trust it.
3. **Pay offline.** The vendor types the amount and shows a QR code. You scan it, check the name and amount, enter your PIN and show your payment QR. The vendor scans it and their phone checks it, with no network, in under a second: **Paid ✓**.
4. **It settles by itself.** When either phone gets network, the payment uploads. Kobo's ledger moves the money from you to the vendor, and the vendor cashes out to their bank through Novac.

On top of that, a **Telegram assistant** runs vendors' and students' money by chat (*"How much I make today?"*, *"Cash me out"*), a **fraud review agent** explains any double-spend attempt, and **nudges** top students up before they get stuck.

## 3. Who it's for

### Personas

**Tolu, 300L student, Moremi Hall.** Has a bank app and ₦15k, but data runs out mid-week and the hall's network is poor. Buys food twice a day at the buttery and prints notes before tests. *Wants:* to pay without begging or borrowing data. *Will love:* paying in airplane mode, seeing exactly what's left.

**Mama Tolu, food vendor near SUB.** Smartphone, uses transfers but hates waiting for alerts and has been burnt by fake screenshots. *Wants:* proof she's been paid, right now, and her money in her bank by evening. *Will love:* the big green **Paid ✓**, the daily cash-out, asking in Pidgin how much she made.

**Seun, runs SUB Printing.** Busy at exam time with long queues. *Wants:* fast payment with no "let me check my alert". *Will love:* one scan, next customer.

**Kemi, keke driver on the campus route** (after the hackathon). Collects ₦100–₦300 fares all day, often in network dead spots. *Wants:* no change wahala.

### Jobs to be done

| As a… | I want to… | So that… |
|---|---|---|
| student | pay a vendor when I have no data or network | I don't have to owe or borrow |
| student | see how much offline money I have left | I know before I get to the counter |
| student | top up from my bank or by USSD | I don't need cash |
| vendor | know instantly and for certain that I've been paid | I can serve the next customer |
| vendor | get my money into my bank every day | Kobo isn't a place my money gets stuck |
| vendor | ask how much I made today in my own language | I don't need to dig through an app |
| Kobo | catch anyone who tries to pay twice with the same money | honest vendors are never cheated |

## 4. What we're building this week (scope)

### In

- Sign up and log in with phone number + 4-digit PIN; student or vendor role.
- A Novac virtual account per user for top-ups; webhook credits the wallet.
- Load and close an offline allowance (max ₦5,000, max ₦2,000 per payment, 72-hour expiry).
- Offline pay (student) and receive (vendor) with QR codes both ways, working in airplane mode.
- Automatic sync and settlement when back online, from either phone.
- Double-spend detection, honest vendor still paid, cheater frozen.
- Vendor bank details and cash-out through Novac payouts.
- Telegram bot: account linking, `/balance`, `/today`, `/cashout`, `/help`, and free-text questions answered by the assistant agent.
- Fraud review agent and a small admin page to resolve cases.
- Daily nudges by Telegram.
- Landing page and installable PWA.

### Out (say "next" if asked)

- Feature-phone vendors (USSD or SMS acceptance).
- Sound, NFC or Bluetooth transfer.
- Refunds from vendor to student.
- Student-to-student transfers.
- WhatsApp bot.
- Real (live) Novac keys and real money.
- Multi-campus support, vendor categories, receipts by email.

## 5. Why it can grow

- **Two-sided loop.** Every vendor on Kobo gives students a reason to join; every student who asks *"you dey use Kobo?"* brings a vendor. We seed it with three vendors near SUB and Moremi.
- **It works where nothing else does.** Nobody else takes a payment in airplane mode. That's the hook and the word of mouth.
- **Cheap to run.** Payments settle in our own ledger; Novac is only touched on the way in and out. The AI runs on a free tier.
- **Not only OAU.** Bad data and network affect every Nigerian campus, market and motor park. The same app works for keke drivers and market women in Ife.

## 6. Business model

| Who pays | What | Why it's fair |
|---|---|---|
| Vendors | 0.5% of each settled payment (`VENDOR_FEE_BPS = 50`) | Lower than POS charges, and they get paid when no other method works |
| Students | Nothing | They bring the vendors |

Later: instant cash-out for a small fee, vendor analytics, campus partnerships (halls, departmental dues).

## 7. Why Novac is core, not decoration

Money enters only through Novac (virtual accounts, transfers, USSD) and leaves only through Novac (payouts to vendor banks). Kobo's offline layer sits between the two. Without Novac there is no money in the system to spend offline. See [PAYMENTS.md](PAYMENTS.md).

## 8. What makes it agentic, and why it's cheap

| Agent | What it does | What it never does |
|---|---|---|
| Assistant (Telegram) | Answers questions about balances, sales, payments and payouts using tools; drafts cash-outs | Move money. A human taps **Confirm**. |
| Fraud reviewer | Investigates a double spend, writes a summary for the admin and a calm message for the payer, suggests an action | Decide. Freezing is automatic; unfreezing is a human decision. |
| Nudges | Spots students about to get stuck and vendors with unsynced money, and messages them | Message anyone more than once a day. |

All of it runs on Groq's free tier, so the AI costs ₦0 this week. See [AI_LAYER.md](AI_LAYER.md).

## 9. Honest limits (say them before the judges do)

| Limit | What we say |
|---|---|
| Holding money in a wallet is regulated by the CBN. | For the hackathon it's test mode. To launch, we'd run under a licensed partner. |
| A determined attacker could extract a phone's keys and double-spend. | That's why offline money is capped at ₦5,000 and ₦2,000 per payment, and anyone who double-spends is caught for certain at settlement, frozen and charged. Offline card schemes use the same idea. |
| The vendor needs a smartphone for v1. | Feature-phone acceptance is next. |
| The AI free tier has rate limits. | Commands work without the AI; we'd move to a paid tier for scale. |

## 10. Success this week

| Measure | Target |
|---|---|
| Live demo | Works end to end on two real phones in airplane mode, three times in a row on Monday |
| Real pilot | At least one real vendor accepts a test payment from a team member on Sunday or Monday |
| Reliability | Zero ledger imbalance in any test; every money test passes |
| Speed | Scan → **Paid ✓** under 2 seconds on a mid-range Android |
| AI | ≥ 18 of 20 eval cases pass |

## 11. Glossary

| Word | Meaning |
|---|---|
| Wallet | The user's online Kobo balance, held in the ledger |
| Offline allowance | Money moved from the wallet onto one device, signed by the server, spendable offline until it expires |
| Request | The QR the vendor shows: who to pay and how much |
| Payment token | The QR the payer shows: a signed, numbered promise to pay that request out of the allowance |
| Settlement | The server checking a token and moving the money in the ledger |
| Double spend | Two different tokens with the same allowance and number; proof of cheating |
| Payout / cash-out | Sending a vendor's wallet balance to their bank through Novac |
| Kobo | ₦0.01. Also our name. |
