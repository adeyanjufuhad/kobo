# TASK-04: Fraud review agent and admin page

**For:** Habeeb · **Branch:** `habeeb/task-04-fraud` · **Day:** Sat 12 · **Depends on:** TASK-03; David TASK-04 calls your `onFraudDetected`

## Read first

- [AI_LAYER.md](../AI_LAYER.md) §4 and §6
- [OFFLINE_PROTOCOL.md](../OFFLINE_PROTOCOL.md) §7
- [PAYMENTS.md](../PAYMENTS.md) §6

## Goal

When settlement finds a double spend, a fraud case opens with a clear write-up, the payer is told why they're frozen, and an admin can resolve it on a web page.

## Build

```
apps/api/src/modules/fraud/
  index.ts        onFraudDetected(event)   ← export this first, as a stub, so David can import it on day 1
  evidence.ts     gathers facts in code (decoded tokens via @kobo/engine, allowance, last 20 tx, account age, past cases)
  review.ts       one model call, structured output per AI_LAYER.md §4
  routes.ts       GET /v1/admin/fraud-cases, POST /v1/admin/fraud-cases/:id/resolve (requireRole('admin'))
apps/api/src/db/schema.ts   fraud_cases
apps/web/app/admin/fraud/    page.tsx (list), [id]/page.tsx (case); client components using Fuhad's UI
apps/api/test/fraud.test.ts
```

## Steps

1. **Today:** push a PR with only the `onFraudDetected` stub (logs the event) so David isn't blocked.
2. `onFraudDetected` is called after the payer is already frozen. It must never throw into settlement: catch, log, and leave the case with `summary = null` to retry later.
3. Evidence in code, then one call to `AI_MODEL_FRAUD` (`openai/gpt-oss-120b`) with no tools and `response_format: { type: "json_schema", json_schema: { name: "fraud_review", strict: true, schema } }` for the JSON shape. Keep the evidence under ~3,000 tokens. Save to `fraud_cases`. If rate-limited, leave `summary = null`; a retry runs with the nudges cron.
4. Message the payer on Telegram (if linked) with `messageToUser`.
5. Admin page: list open cases, show summary, suggestion, confidence and raw evidence; Resolve buttons call the API. `unfreeze` clears `users.frozen_at`.
6. Make one admin user in the seed (TASK-05).

## Done when

- [ ] Staged double spend (David's test helper) → a case with a readable summary within 10 seconds
- [ ] The payer gets the Telegram message
- [ ] Admin can resolve and unfreeze from the web page
- [ ] If the Groq call fails or is rate-limited, settlement still finishes and the case is saved without a summary (test)
- [ ] Non-admins get `403` on admin routes (test)
- [ ] `pnpm typecheck && pnpm test` pass
