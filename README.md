<div align="center">

<img src="apps/web/public/brand/kobo-logo.png" alt="Kobo logo" width="88" />

# Kobo

**Pay without data. Even in airplane mode.**

An offline-first campus wallet for Obafemi Awolowo University (OAU), with money in and out through Novac.

[**Open the live app**](https://kobo-vert.vercel.app) · [Try it in 2 minutes](#try-it-in-2-minutes) · [How it works](#how-an-offline-payment-works) · [Architecture](#system-architecture) · [Novac](#how-we-use-novac)

![Next.js 16](https://img.shields.io/badge/Next.js-16-0b6e4f) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-0b6e4f) ![Payments: Novac](https://img.shields.io/badge/Payments-Novac-0b6e4f) ![Tests: 360 passing](https://img.shields.io/badge/tests-360_passing-0b6e4f)

<img src="docs/screens/landing.webp" alt="Kobo landing page: Pay without data. Even in airplane mode." width="100%" />

</div>

## The problem

A student has ₦20,000 in the bank and can't pay for ₦800 of rice, because their data finished this morning.

On campus, small payments fail for reasons that have nothing to do with money:

| What goes wrong | What it looks like at the counter |
| --- | --- |
| **Data runs out** | The bank app won't open, so the student owes or goes without |
| **The network drops** | Lecture theatres, hostels and power cuts leave transfers stuck on "pending" |
| **Alerts are slow or fake** | Vendors wait 20 minutes for an alert, or get shown a fake screenshot |
| **Cash is scarce** | POS agents charge a fee, and vendors have no change |

Every payment app assumes both people are online. On campus, often neither is.

## The solution

Kobo moves the internet part of a payment to **before** and **after** the counter. Students load money onto their phone while they have data. At the counter, two QR codes do the rest, with **no network on either phone**.

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screens/step-1-request.webp" alt="Vendor's phone showing a QR code for ₦800" /><br /><b>1. Vendor asks</b><br />Types ₦800 and shows a QR code</td>
    <td align="center" width="25%"><img src="docs/screens/step-2-confirm.webp" alt="Student's phone asking for a PIN to pay Mama Tolu's Buttery ₦800" /><br /><b>2. Student confirms</b><br />Scans it, checks the name, enters a PIN</td>
    <td align="center" width="25%"><img src="docs/screens/step-3-show.webp" alt="Student's phone showing the signed payment QR code" /><br /><b>3. Student shows</b><br />The phone signs the payment as a QR code</td>
    <td align="center" width="25%"><img src="docs/screens/step-4-paid.webp" alt="Vendor's phone showing Paid ₦800" /><br /><b>4. Vendor is paid</b><br />The phone checks the signatures itself</td>
  </tr>
</table>

When either phone is back online, the payment settles by itself and the vendor can cash out to their bank.

## A look inside

**The student's dashboard:** offline money first, then the wallet, sync status and recent payments.

<img src="docs/screens/dashboard.webp" alt="Student dashboard with ₦1,200 of offline money ready and ₦3,000 in the wallet" width="100%" />

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screens/topup.webp" alt="Top up screen with card amounts and a Novac account number" /><br /><b>Top up</b><br />By card or bank transfer, through Novac</td>
    <td align="center" width="25%"><img src="docs/screens/load.webp" alt="Load offline money screen" /><br /><b>Load offline money</b><br />Up to ₦5,000, good for 3 days</td>
    <td align="center" width="25%"><img src="docs/screens/home-vendor.webp" alt="Vendor home showing ₦15,000 from 10 payments today" /><br /><b>Vendor home</b><br />Today's sales, then cash out</td>
    <td align="center" width="25%"><img src="docs/screens/activity.webp" alt="Activity list with settled payments" /><br /><b>Activity</b><br />Every payment and whether it has settled</td>
  </tr>
</table>

<sub>Screenshots come from a local copy with demo accounts. The account number on the top-up screen is a sample.</sub>

## Try it in 2 minutes

Kobo runs on Novac's **test mode**, so no real money moves.

1. Open **<https://kobo-vert.vercel.app/app/register>** and create a student account.
2. Tap **Top up**, pick an amount, then tap **Top up ₦1,000**. Novac's own payment page opens.
3. Pay with [Novac's published test card](https://developer.novacpayment.com/docs/api-basics/testing):

   | Card number | Expiry | CVC | PIN | OTP |
   | --- | --- | --- | --- | --- |
   | `5555 5555 5555 4444` | `12/30` | `123` | `1234` | any 6 digits |

4. You return to Kobo, and the wallet goes up once Novac confirms the payment.

**To see an offline payment,** use two phones. Register a vendor on the second one, tap **Load offline money** on the first, then switch both to airplane mode and pay.

## System architecture

```mermaid
flowchart TB
  subgraph campus["At the counter: no network needed"]
    direction LR
    S["Student's phone<br/>signs payments"]
    V["Vendor's phone<br/>checks signatures"]
    V -- "1. request QR" --> S
    S -- "2. signed payment QR" --> V
  end

  subgraph vercel["Vercel"]
    WEB["Web app<br/>Next.js PWA, works offline"]
    API["API<br/>Hono"]
    MONEY["Money<br/>ledger, offline money, settlement, cash-outs"]
    AI["Assistant<br/>Telegram bot, fraud review, nudges"]
    WEB -- "/api" --> API
    API --> MONEY
    API --> AI
    AI -- "reads balances, drafts cash-outs" --> MONEY
  end

  campus -- "syncs when either phone is online" --> WEB

  MONEY <--> DB[("Postgres on Neon<br/>double-entry ledger")]
  MONEY <-- "top-ups, webhooks, cash-outs" --> NOVAC["Novac"]
  NOVAC <--> BANK["Cards and Nigerian banks"]
  AI <--> TG["Telegram"]
  AI <--> GROQ["Groq<br/>open AI models"]

  classDef phone fill:#e3f4ec,stroke:#0b6e4f,color:#05301f
  classDef kobo fill:#0b6e4f,stroke:#05301f,color:#ffffff
  classDef outside fill:#fdf3d7,stroke:#b7791f,color:#3d2a05
  class S,V phone
  class WEB,API,MONEY,AI,DB kobo
  class NOVAC,BANK,TG,GROQ outside
```

Three choices shape everything else:

- **The same code checks a payment on the phone and on the server.** The offline engine (`packages/engine`) is pure TypeScript with no network, clock or storage of its own.
- **Balances are never stored.** Every balance is the sum of double-entry ledger rows, so money can't appear or vanish unnoticed.
- **Novac is the only door for money.** All Novac calls live in one file, `apps/api/src/modules/payments/novac.ts`.

The full design is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## How an offline payment works

```mermaid
sequenceDiagram
  autonumber
  participant S as Student's phone
  participant V as Vendor's phone
  participant K as Kobo API
  participant N as Novac

  rect rgba(46, 160, 110, 0.15)
  Note over S,N: Before, with data
  S->>K: Top up
  K->>N: Open a card checkout
  N-->>K: Webhook: payment confirmed
  S->>K: Load ₦2,000 of offline money
  K-->>S: Allowance signed by Kobo, valid for 72 hours
  end

  rect rgba(230, 170, 40, 0.18)
  Note over S,V: At the counter, both phones in airplane mode
  V->>S: Request QR: Mama Tolu, ₦800
  S->>S: PIN, then sign payment number 1
  S->>V: Payment QR
  V->>V: Check both signatures, then show Paid
  end

  rect rgba(46, 160, 110, 0.15)
  Note over S,N: After, when either phone is online
  V->>K: Upload the payment
  K->>K: Check it again and pay the vendor ₦796
  V->>K: Cash out
  K->>N: Transfer to the vendor's bank
  end
```

Each payment carries two Ed25519 signatures: Kobo's on the offline money, and the phone's on the payment itself. That's why a vendor can trust it without calling anyone.

## What if someone cheats?

No offline system can stop a copied phone from spending the same money twice while everyone is disconnected. Kobo limits the damage, then **proves the cheating** when the payments sync.

```mermaid
flowchart LR
  A["Payment uploaded"] --> B{"Both signatures<br/>valid?"}
  B -- "No" --> R["Rejected"]
  B -- "Yes" --> C{"Payment number<br/>seen before?"}
  C -- "No" --> P["Vendor paid"]
  C -- "Yes, identical" --> D["Harmless repeat,<br/>nothing moves"]
  C -- "Yes, but different" --> F["Double spend proven"]
  F --> G["Honest vendor<br/>still paid"]
  F --> H["Cheater's<br/>account paused"]
  F --> I["Case opened for<br/>a person to review"]

  classDef good fill:#e3f4ec,stroke:#0b6e4f,color:#05301f
  classDef bad fill:#fde2e0,stroke:#b3261e,color:#410e0b
  class P,D,G good
  class R,F,H,I bad
```

- **The loss is capped:** ₦5,000 of offline money per phone and ₦2,000 per payment, expiring after 72 hours.
- **The vendor never loses out.** Any shortfall comes from the cheater's wallet first, then from Kobo.
- **A person decides.** AI writes the case summary, but only an admin can unpause an account.

<img src="docs/screens/fraud-case.webp" alt="Admin fraud case showing two ₦1,500 payments with the same payment number, and the AI review" width="100%" />

## How we use Novac

| Feature | Novac API | Where things stand |
| --- | --- | --- |
| **Card top-up** | Hosted checkout and transaction verify | **Proven on the live app:** a ₦1,000 test-card payment was credited exactly once |
| **Bank-transfer top-up** | Virtual accounts, one per user | Accounts created in Novac's test mode; the funding step is covered by tests |
| **Vendor cash-out** | Banks, account-name check, transfers | **Proven on the live app:** a ₦200 test-mode cash-out was confirmed by Novac's webhook 3 seconds after the tap. Test mode allows ₦100 to ₦200 per cash-out, which is Novac's limit |
| **Webhooks** | Collections and payouts | Live for card payments and cash-outs. Card payments are checked, de-duplicated and verified with Novac before any credit |

**How we keep it safe:**

- Coming back from Novac's page credits nothing. Only a verified webhook does, once per payment and only for the exact amount.
- Kobo never sees or stores card details.
- Every cash-out has an idempotency key, so a retry can't pay twice.
- A refused cash-out returns the money. If Novac's answer is unclear, the cash-out stays pending until we know, so nobody is paid twice.

## The assistant

Vendors and students can ask about their money on Telegram, in English, Pidgin or Yoruba: *"How much I make today?"*

| It can | It can't |
| --- | --- |
| Answer questions about balances, sales, payments and cash-outs | Move money: it only drafts a cash-out, and a person must tap **Confirm** |
| Answer `/balance`, `/today` and the menu buttons without using AI | See anyone else's account: the user's ID comes from our server, never from the model |
| Explain a double spend to the admin and the payer | Decide the outcome: pausing is automatic, and unpausing needs a person |

It runs on Groq's free tier, so it has cost ₦0 so far. It passes 18 of our 20 test conversations.

## Why it can grow

- **Simple pricing:** vendors pay 0.5% of each payment, and students pay nothing. On ₦800, the vendor keeps ₦796.
- **Each side brings the other.** Every vendor gives students a reason to join, and every student brings the next vendor.
- **Not only OAU.** The same problem exists on other campuses, in markets and in motor parks.

## What we'd fix before launch

- **Licensing:** holding people's money in Nigeria needs a licensed partner. That's why Kobo is in test mode.
- **Phones:** vendors need a smartphone for now. Feature phones come next.
- **Lost phones:** if both phones are lost before either one syncs, that payment is gone. The ₦2,000 limit keeps this small.

## Tech stack

| Layer | What we used |
| --- | --- |
| Web app | Next.js 16, React 19, Tailwind CSS 4, Serwist (offline), IndexedDB |
| Offline engine | TypeScript, `@noble/curves` (Ed25519), `cbor-x` (small QR codes) |
| API | Hono on Vercel, Zod, Drizzle ORM |
| Database | Postgres on Neon |
| Payments | Novac |
| AI and chat | Groq (`gpt-oss-20b`, `gpt-oss-120b`), Telegram through grammY |
| Testing | Vitest, Testing Library, Playwright |

```
apps/web          Landing page, wallet and admin pages
apps/api          API: accounts, ledger, Novac, settlement, cash-outs, bot, fraud review
packages/engine   Offline payment protocol: sign, check, encode
packages/shared   Types and rules shared by the web app and the API
docs              Design docs, one per topic
```

## Run it locally

You need Node 22, pnpm 9 and a Postgres database.

```bash
pnpm install
cp .env.example .env          # fill in your values
pnpm --filter api db:migrate
DEMO_SEED=1 DEMO_PIN=<4 digits> pnpm --filter api db:seed
pnpm dev                      # web on :3000, API on :8787
pnpm check                    # types, lint and all 360 tests
```

More in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

## Team

Built in one week for the **GDG OAU Builders Jam**, December 2026.

| | Built |
| --- | --- |
| **Fuhad** | Offline engine, web app and landing page |
| **David** | Accounts, ledger, Novac, settlement and cash-outs |
| **Habeeb** | Telegram assistant, fraud review, nudges and deployment |

## Read more

| If you want to know… | Read |
| --- | --- |
| How the offline protocol works, byte by byte | [`docs/OFFLINE_PROTOCOL.md`](docs/OFFLINE_PROTOCOL.md) |
| How money moves and how Novac fits in | [`docs/PAYMENTS.md`](docs/PAYMENTS.md) |
| What we protect against | [`docs/SECURITY.md`](docs/SECURITY.md) |
| How the AI is kept in bounds | [`docs/AI_LAYER.md`](docs/AI_LAYER.md) |
| The rules every change has to follow | [`RULES.md`](RULES.md) |
| Everything else | [`docs/README.md`](docs/README.md) |
