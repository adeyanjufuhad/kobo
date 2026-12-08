# TASK-05: Nudges, demo data and evals

**For:** Habeeb · **Branch:** `habeeb/task-05-nudges-evals` · **Day:** Sun 13 · **Depends on:** TASK-03, David TASK-04

## Read first

- [AI_LAYER.md](../AI_LAYER.md) §5 and §7
- [PRODUCT.md](../PRODUCT.md) §7 (the demo needs this data)

## Goal

Daily nudges go out, the demo has realistic data, and we have real numbers for "how much AI capacity we have on the free tier".

## Build

```
apps/api/src/modules/nudges/  rules.ts (the four rules in AI_LAYER.md §5), service.ts, route for /v1/cron/nudges
apps/api/src/db/seed.ts       demo users: 2 students, 3 vendors ("Moremi Buttery", "SUB Printing", "Mama Tolu"), 1 admin;
                              a week of settled payments so /today and summaries look real;
                              one staged double-spend fraud case with a finished write-up
apps/api/src/modules/ai/evals/assistant.cases.json   ~20 cases (English, Pidgin, Yoruba)
apps/api/src/modules/ai/evals/run.ts                 pnpm --filter api eval
docs/AI_LAYER.md               add a "Measured usage" line with the real numbers
```

## Steps

1. Nudge rules from AI_LAYER.md §5 as plain functions with tests; template messages; max one per user per day; log what was sent.
2. Seed script that can be re-run safely (wipes demo users only).
3. Eval cases: each has a message, the fixture user, and checks (tool called, number in reply, refused to move money, language). The runner uses the **dev** Groq key, waits between cases to stay under 30 requests a minute, and prints pass/fail and total tokens.
4. From `ai_calls`, compute average tokens and requests per chat turn and per fraud review, and how many chat turns per minute and per day that allows on the free tier. Put it in AI_LAYER.md and send it to Fuhad for the pitch ("our AI runs on a free tier and costs ₦0").

## Done when

- [ ] `pnpm db:seed` gives a demo-ready database in one command
- [ ] Running the nudge cron twice in a day sends each user at most one message (test)
- [ ] Evals: ≥ 18/20 pass
- [ ] AI_LAYER.md has the measured tokens per turn and turns per minute/day
- [ ] `pnpm typecheck && pnpm test` pass
