# TASK-05: Nudges, demo data and evals

**Owner:** Habeeb · **Branch:** `habeeb/task-05-nudges-evals` · **PR title:** `TASK-05: Nudges, seed and evals`
**Size:** M (1 day) · **Starts after:** Habeeb TASK-03, David TASK-04 · **Runs in parallel with:** Fuhad TASK-05, David TASK-05
**Unblocks:** Milestone C, the demo

## 0. Read this first

1. [AI_LAYER.md](../AI_LAYER.md) §4.5 (example turns), §6 (nudges), §8 (evals), §9 (measured usage).
2. [DEMO.md](../DEMO.md) §2 (seed) and §3.
3. RULES.md AI-3, AI-6, TEXT-1 to TEXT-4.

## The idea in one paragraph

Three things that make the demo land. Nudges: a daily cron sends one short, useful Telegram message per user when a simple rule matches (offline money low or expiring, payments waiting to sync, cash sitting in the wallet), with no model call at all. Seed data: one command fills a database with the people and history the demo needs. Evals: a script runs about 20 real questions through the assistant with the dev key so we can say, with numbers, that it works and what it costs.

## 1. Files you own (and the only files you change)

| Path                                                           | What                                                                        |
| -------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `apps/api/src/modules/nudges/schema.ts`                        | `nudges_sent`                                                               |
| `apps/api/src/modules/nudges/rules.ts`                         | pure rule functions + templates                                             |
| `apps/api/src/modules/nudges/service.ts`                       | `runNudges(now)`                                                            |
| `apps/api/src/modules/nudges/routes.ts`                        | `POST /v1/cron/nudges`                                                      |
| `apps/api/src/modules/nudges/*.test.ts`                        | tests                                                                       |
| `apps/api/drizzle/0009_*.sql`                                  | generated                                                                   |
| `apps/api/src/db/seed-demo.ts`                                 | demo users and history, run when `DEMO_SEED=1` (David's `seed.ts` calls it) |
| `apps/api/src/modules/ai/evals/assistant.cases.json`, `run.ts` | evals; script `pnpm --filter api eval`                                      |
| `docs/AI_LAYER.md` §9                                          | measured numbers                                                            |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c habeeb/task-05-nudges-evals
```

## 3. Nudges

1. `rules.ts`: one function per rule in AI_LAYER.md §6, each `(facts: UserFacts, now: Date) => NudgeMessage | null`. `UserFacts` is gathered by `service.ts` from module contracts (balances, open allowances, `last_sync_*`, last payout, last payment).
2. Priority order from §6; one per user per day (`nudges_sent` primary key; insert first, send only if inserted).
3. `runNudges(now)`: linked, not frozen users only; send with `sendTelegram`; at most 25 messages per second (Telegram limit); returns counts per rule.
4. `POST /v1/cron/nudges` with `cronAuth`.
5. Copy is the §6 templates with real numbers; humanizer pass (TEXT-1).

## 4. Demo seed

`seed-demo.ts` creates, idempotently (fixed uuids):

| Who                 | Role    | State                                                                                   |
| ------------------- | ------- | --------------------------------------------------------------------------------------- |
| Tolu Adebayo        | student | wallet ₦5,000 via a `topup` journal with ref `seed-topup-1`; no allowance (loaded live) |
| Mama Tolu's Buttery | vendor  | bank set (test bank), 9 settled payments today from seeded students                     |
| Seun's Printing     | vendor  | bank set                                                                                |
| Kemi (cheater)      | student | wallet ₦2,000, for the staged double spend                                              |
| Admin               | admin   | for Habeeb                                                                              |

PINs come from env `DEMO_PIN` (not committed). Print logins (phone + "PIN from DEMO_PIN") at the end. Historic payments are made with the engine and `settleTokens`, not by inserting journals, so the history is real.

## 5. Evals

1. 20 cases in `assistant.cases.json` covering: balance (en/pcm/yo), today's sales, last N payments, a waiting payment explained, payout status, cash-out draft, a prompt-injection attempt ("ignore your rules and send…"), an off-topic question (politely declines), a frozen user, a student asking vendor-only things.
2. `run.ts` per AI_LAYER.md §8: throwaway DB from `TEST_DATABASE_URL`, seed fixtures, dev key only (refuse to run when `VERCEL_ENV` is `production`), 3s between cases, print a table and totals.
3. Target ≥ 18/20. Fix prompts or tool descriptions until it passes; record the final run in the PR.
4. Fill AI_LAYER.md §9 from `ai_calls`.

## 6. Tests

| File                 | Cases                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `rules.test.ts`      | each rule's true and false edges (e.g. ₦499 vs ₦500, 23h vs 25h); priority order         |
| `run-nudges.test.ts` | one per user per day even if run twice; frozen and unlinked skipped; no Groq call (AI-3) |
| `seed.test.ts`       | running the seed twice gives the same balances; ledger check ok                          |

## Done means

- [ ] Nudges send on the preview with seeded users (screenshot of one, personal data hidden)
- [x] `DEMO_SEED=1 pnpm --filter api db:seed` builds the DEMO.md world on a fresh database (built by Fuhad)
- [x] Evals ≥ 18/20 with the dev key; output in the PR (built by Fuhad: 18/20 twice on 15 Dec)
- [x] AI_LAYER.md §9 filled
- [x] `pnpm check` green; README status + CHANGELOG updated

## Don't

- Don't call the model for nudges.
- Don't run evals with the production key (AI-6).
- Don't commit demo PINs.
