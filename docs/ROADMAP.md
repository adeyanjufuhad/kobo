# Roadmap

**Owner:** Fuhad. The Jam runs 7–15 December 2026. Confirm the exact submission time and demo format on build.gdgoau.com and write it here: **Submission: ____**.

---

## 1. Milestones

| | When | What works | Checked by |
|---|---|---|---|
| **A** | Fri 11 Dec, evening call | Top up in Novac test mode → load offline money → pay browser-to-browser with both offline | All three on a call |
| **B** | Sat 12 Dec, evening | The payment syncs, the vendor's balance goes up, a staged double spend opens a fraud case | All three |
| **C** | Sun 13 Dec, evening | Full demo on two real phones; bot answers and drafts a cash-out; payout reaches Novac test; backup video recorded | All three |
| Freeze | Sun 13 Dec, 18:00 (move to Mon 14 if needed) | Only demo-checklist fixes after this | Fuhad |

## 2. Day by day

| Day | Date | Fuhad | David | Habeeb |
|---|---|---|---|---|
| 1 | Tue 8 | Docs, repo; F-01 scaffold | Novac test keys; read Novac docs; fill the reference table in PAYMENTS.md §3 | Neon, Vercel, Telegram bot, Groq keys; H-01 starts |
| 2 | Wed 9 | F-02 engine | D-01 database and auth | H-01 CI and deploy |
| 3 | Thu 10 | F-02 done; F-03 shell, auth screens | D-02 ledger | H-02 bot and linking |
| 4 | Fri 11 | F-03 pay and receive offline | D-03 Novac top-ups | H-03 assistant agent → **A** |
| 5 | Sat 12 | F-04 landing page | D-04 allowances and settlement | H-04 fraud review and admin → **B** |
| 6 | Sun 13 | F-05 polish, install, real phones | D-05 payouts | H-05 nudges, seed, evals → **C** |
| 7 | Mon 14 | Slides, rehearse ×3 | Bug fixes; real test at a vendor | Bug fixes; usage numbers for the pitch |
| 8 | Tue 15 | Demo | Demo | Demo |

## 3. Dependencies

```
F-01 scaffold ─┬─> F-02 engine ─┬─> F-03 wallet app ──> F-05 polish
               │                └─> D-04 settlement
               ├─> D-01 auth ──> D-02 ledger ─┬─> D-03 Novac ──> D-05 payouts
               │                              └─> D-04 settlement ──> H-04 fraud
               └─> H-01 infra ──> H-02 bot ──> H-03 assistant ──> H-05 nudges
F-04 landing: needs only F-01 (and DESIGN.md + prompts)
```

Each task says what to mock while its dependency isn't merged (for example F-03 mocks the API with `msw` until D-04 lands; H-03 uses fake ledger reads until D-02 lands).

## 4. Risks

| Risk | Chance | Impact | What we do |
|---|---|---|---|
| Novac test keys late | Medium | High | David asks on day 1; meanwhile `novacFake` lets everything else move; demo can show recorded webhook |
| Novac field names differ from what we expect | High | Medium | Only `novac.ts` touches Novac (MONEY-5); fill the reference table before coding |
| Camera scanning flaky on some phones | Medium | High | Test on 3+ phones on day 6; "Enter code" fallback; bright screen, large QR |
| QR too dense | Medium | Medium | CBOR + short ids keep the token ~260 bytes; QR level M; measured in F-02 |
| Groq free tier rate limit during demo | Low | Medium | Separate prod key; commands skip the model; 120b fallback |
| Service worker serves stale code | Medium | Medium | Version in the footer; "Update ready" toast; test production builds only |
| Someone's branch rots | Medium | Medium | Merge daily; branch max two days |
| Venue network | High | Low | The offline part needs none; hotspot for the rest |

## 5. Cut list

If we're behind, cut in this order:

1. Nudges (show the rule table in the slides).
2. Admin page (show the fraud case in Telegram and the database).
3. Landing page motion.
4. Real payout in test mode (show the API response and the pending state).

Never cut: offline pay and receive, settlement with double-spend handling, Novac top-up, the bot answering "how much did I make today?".

## 6. Working rules for the week

- Merge to `main` at least once a day.
- Evening check-in (15 minutes): what merged, what's blocked, tomorrow.
- Blocked more than an hour: say so in the group.
- Keep this file current; move the freeze if the Jam schedule says otherwise.
