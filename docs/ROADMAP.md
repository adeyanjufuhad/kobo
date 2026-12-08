# Roadmap

**Owner:** Fuhad. The hackathon runs 7–15 December 2026. Confirm the exact submission time and demo format on build.gdgoau.com and write it here: **Submission: ____**.

## Milestones

| Day | Date | Fuhad | David | Habeeb | Done when |
|---|---|---|---|---|---|
| 1 | Tue 8 Dec | Docs, repo, F-01 scaffold | Get Novac test keys; read Novac docs | Neon, Vercel, Telegram bot, Groq keys (prod + dev); H-01 | Everyone can run `pnpm dev` |
| 2 | Wed 9 | F-02 engine | D-01 database and auth | H-01 CI and deploy | Engine signs and verifies in tests; login works |
| 3 | Thu 10 | F-02 engine done, F-03 web shell | D-02 ledger | H-02 Telegram bot and linking | Engine 100% tested; ledger tested |
| 4 | Fri 11 | F-03 pay and receive offline | D-03 Novac top-ups | H-03 agent with tools | **Milestone A:** top up in test mode, load allowance, pay offline browser-to-browser |
| 5 | Sat 12 | F-04 landing page | D-04 allowances and settlement | H-04 fraud review and admin page | **Milestone B:** a payment syncs and the vendor's balance goes up |
| 6 | Sun 13 | F-05 offline polish, install, real phones | D-05 payouts | H-05 nudges, seed data, evals | **Milestone C:** full demo works on two real phones; record backup video |
| 7 | Mon 14 | Pitch deck, rehearse | Fix bugs, run a real test at a vendor | Fix bugs, cost numbers for the pitch | Demo rehearsed three times |
| 8 | Tue 15 | Demo | Demo | Demo | Submitted |

## Cut list (if we're behind, cut in this order)

1. Nudges (keep templates in the pitch)
2. Admin page (show the fraud case in the database or in Telegram instead)
3. Landing page animation
4. Payouts to a real bank in test mode (show the API response)

Never cut: offline pay and receive, settlement, Novac top-up, the Telegram agent answering "how much I make today?".

## Rules for the week

- Merge to `main` at least once a day. No branch lives more than two days.
- The integration milestones (A, B, C) are checked together on a call that evening.
- If you're blocked for more than an hour, say so in the group.
