# Product

**Owner:** Fuhad

## 1. The problem

On OAU campus, paying for small things fails all the time:

- **Data runs out.** A student with ₦20k in the bank can't pay for ₦800 of food because they have no data.
- **Network drops** in lecture theatres, hostel corners and during outages, when towers go down. Transfers hang on "pending" and vendors don't trust them.
- **Cash is scarce**, and POS charges are high.
- So people stand at the buttery saying *"abeg I'll send it later"*. Vendors lose money, students lose time, and everyone screenshots fake transfer alerts.

Every payment app assumes you are online. On campus, you often aren't.

## 2. The idea

Kobo lets you pay **with no data and no network**.

1. **Top up while online.** Fund your Kobo wallet from any bank through Novac (transfer to your own virtual account, or USSD, which needs no data).
2. **Load an offline allowance**, up to ₦5,000, onto your phone. The server signs it.
3. **Pay offline.** The vendor shows a QR with the amount. You scan it, confirm, and show your payment QR. The vendor's phone checks the signatures without any network and says **Paid ✓**.
4. **It settles by itself.** When either phone comes back online, the payment uploads, the ledger moves the money, and Novac pays the vendor's bank account.

A small AI agent on Telegram looks after vendors and students: *"How much I make today?"*, *"Cash me out"*, *"Why did this payment fail?"*. A fraud review agent explains any double-spend attempt.

## 3. Who it's for

| User | What they get |
|---|---|
| **Students** | Pay anywhere on campus even with no data. No more "I'll send it later". |
| **Vendors** (buttery, printing, mama put, keke, barbers) | Get paid instantly with proof, even offline. Daily payout to the bank. A chat assistant in Pidgin, Yoruba or English. |
| **Kobo** | A small fee on vendor settlement (0.5%), free for students. |

## 4. Why it can grow

- **Every vendor brings students and every student brings vendors.** A student who uses Kobo at one buttery asks the next vendor "you dey use Kobo?".
- **It works where nothing else does.** That's the hook: nobody else can take a payment in airplane mode.
- **It isn't just for OAU.** Bad data and network affect every campus and every market in Nigeria. The same app works for keke drivers and market women in Ife.

## 5. Why Novac is core, not decoration

Money enters through Novac (virtual accounts, USSD, transfer), and leaves through Novac (payouts to vendor banks). Kobo's offline layer sits between the two. Without Novac there is no money in the system.

## 6. Honest limits (say these in the pitch before the judges do)

- **Holding money in a wallet is regulated** by the CBN. After the hackathon we would run under a licensed partner. For the demo it's test mode.
- **A phone's stored keys could be extracted** by a determined attacker. That's why the offline allowance is capped (₦5,000, max ₦2,000 per payment) and anyone who double-spends is caught at settlement, frozen and charged from their online balance.
- **The vendor needs a smartphone** for v1. A feature-phone vendor mode is future work.

## 7. The demo (3 minutes)

The demo must work live. Rehearse it on real phones at least three times.

1. **Hook (20s).** "Who here has stood at the buttery with money in the bank and no data?" Hands go up.
2. **Top-up (30s).** On a student phone, show the wallet. Top up ₦3,000 by transfer to the Kobo virtual account (Novac test mode). Balance updates live from the webhook. Load ₦2,000 as offline allowance.
3. **The moment (45s).** "Everyone, turn on airplane mode." Put **both phones in airplane mode** on the projector. Vendor enters ₦800 and shows a QR. Student scans, confirms, shows a QR. Vendor scans: **Paid ✓**. No network.
4. **Settlement (30s).** Turn the vendor phone's network back on. The payment syncs; the vendor's balance goes up. Tap **Cash out**; the Novac payout is shown.
5. **The agent (30s).** On Telegram the vendor types *"how much I don make today?"* and gets the answer in Pidgin. Then show the fraud agent's explanation of a double-spend attempt we staged earlier.
6. **Close (15s).** "Payments shouldn't need data. Kobo."

**Backup:** record a full screen video of the demo on Sunday 13 December in case the venue network or a phone fails.

## 8. What judges will ask, and our answers

| Question | Answer |
|---|---|
| What stops someone paying twice with the same money? | Every payment is signed and numbered. A second use of the same number is caught at settlement, which is cryptographic proof. The allowance cap limits the damage and the account is frozen. |
| Isn't this just a wallet? | No wallet in Nigeria works with zero network. That's the whole point. |
| What's agentic about it? | Vendors run their money by chatting; the fraud agent investigates and explains cases; nudges top students up before they get stuck. The model never moves money itself. |
| How do you make money? | 0.5% on vendor settlement. Free for students. |
