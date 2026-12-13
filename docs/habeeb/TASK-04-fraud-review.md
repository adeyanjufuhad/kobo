# TASK-04: Fraud review agent and admin pages

**Owner:** Habeeb · **Branch:** `habeeb/task-04-fraud-review` · **PR title:** `TASK-04: Fraud review agent and admin`
**Size:** L (1 day) · **Starts after:** Habeeb TASK-03 (`ai/client.ts`); **day 1:** commit the `onFraudDetected` stub so David can call it
**Needs:** David TASK-04 (calls you) · **Runs in parallel with:** David TASK-04, Fuhad TASK-04 · **Unblocks:** Milestone B, the demo's double-spend moment

## 0. Read this first

1. [AI_LAYER.md](../AI_LAYER.md) §1 (rule 3) and §5. §5 is the spec.
2. [PAYMENTS.md](../PAYMENTS.md) §7 (fraud cover) and [OFFLINE_PROTOCOL.md](../OFFLINE_PROTOCOL.md) §10 (threats).
3. [SCREENS.md](../SCREENS.md) S20 to S22, [DESIGN.md](../DESIGN.md), RULES.md UI and SEC-5.
4. [API.md](../API.md) "Admin" section.

## The idea in one paragraph

When settlement proves a double spend, code has already done the important things: both vendors are paid, the gap is covered and the payer is frozen. This task records the case, gathers the evidence, and asks the bigger Groq model for a calm summary, a message to the user and a suggested action in strict JSON. A person then decides on a small admin page. The model explains; it never decides or moves money.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/api/src/modules/fraud/schema.ts` | `fraud_cases` |
| `apps/api/src/modules/fraud/index.ts` | `onFraudDetected` (stub on day 1, real later) |
| `apps/api/src/modules/fraud/service.ts` | create case, review, retry, resolve |
| `apps/api/src/modules/fraud/evidence.ts` | gather evidence in code (§5.2) |
| `apps/api/src/modules/fraud/prompt.ts` | system prompt + JSON schema |
| `apps/api/src/modules/fraud/routes.ts` | admin routes + `POST /v1/cron/retry-fraud-reviews` |
| `apps/api/src/modules/fraud/*.test.ts` | tests |
| `apps/api/drizzle/0008_*.sql` | generated |
| `apps/web/app/admin/**` | S20 to S22 (client pages, static, `adm-` prefix) |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c habeeb/task-04-fraud-review
```

**Day 1 stub** (separate tiny PR, merge fast):

```ts
// fraud/index.ts
export type FraudEvent = {
  payerId: string; allowanceId: string; seq: number; tokens: [string, string];
  kind: "double_spend" | "overspend" | "after_close";
  coveredFromWalletKobo: number; coveredFromLossKobo: number;
};
export async function onFraudDetected(_e: FraudEvent): Promise<void> {}
```

## 3. Case and evidence

1. `onFraudDetected(e)`: in `try/catch` (never throws, AI_LAYER.md §5.1); insert `fraud_cases` with `on conflict (allowance_id, seq) do nothing` so re-uploads don't make duplicates; then `review(caseId)` without awaiting the settlement response (use `waitUntil` from `@vercel/functions` if available, else await with a 20s cap).
2. `evidence.ts` builds the §5.2 object from module contracts only (engine `decode*` for the tokens, `auth.getUser`, `ledger.listTransactions`, previous cases). Keep it under ~3,000 tokens; no phone numbers or matric numbers (SEC-2).

## 4. Review

1. One `chat({ route: "fraud", model: AI_MODEL_FRAUD, responseFormat: strict schema, temperature 0.2, maxCompletionTokens 800 })`, no tools.
2. Parse with zod against the same schema. Malformed or missing → save `suggested_action: "needs_human"`, `confidence: "low"`, summary "The review didn't finish. Look at the evidence." (never block on the model).
3. `rate_limited` → leave `summary` null, increment `review_attempts`; the retry cron picks it up (max 5 per run, give up after 5 attempts with the fallback above).
4. Send `messageToUser` with `sendTelegram` if linked. The prompt tells the model the message must not accuse, must say the account is paused while a person checks, and must give one next step.

## 5. Admin API and pages

API (all `requireRole("admin")`, SEC-5), exactly as API.md "Admin": list, get, resolve. Resolve: `unfreeze` → `auth.unfreezeUser`; `keep_frozen` → nothing changes; both store `resolution`, `resolution_note` (required, 5–500 chars), `resolved_by`, `resolved_at`.

Pages (SCREENS.md S20–S22), all `"use client"`, using Fuhad's `lib/api.ts` and `components/ui` (don't fork them):

- `/admin/fraud`: table, Open/Resolved filter.
- `/admin/fraud/case?id=…`: summary, suggestion, confidence, innocent reason, both payments side by side, two secondary buttons, required note.
- `/admin/ledger`: runs the ledger check.

## 6. Tests

| File | Cases |
|---|---|
| `on-fraud.test.ts` | creates one case even when called 3 times; never throws when review fails; evidence has no phone/matric |
| `review.test.ts` (`fakeChat`) | valid JSON saved; malformed JSON → `needs_human`; rate limited → summary null, retry cron completes it; 5 failures → fallback |
| `admin.test.ts` | student → 403; resolve unfreeze unfreezes; keep_frozen keeps; note required |
| `admin-pages.test.tsx` | case page renders both payments; buttons disabled until a note is typed |

## Done means

- [ ] Staged double spend (DEMO.md §4) on the preview: case appears, summary arrives within a minute, payer gets the Telegram message
- [x] Admin can resolve; only admins can see the pages or call the API
- [x] Model output never changes money or the freeze by itself (grep: no `unfreezeUser` outside `resolve`)
- [x] `pnpm check` green; README status + CHANGELOG updated

## Don't

- Don't let the model's suggestion run automatically.
- Don't put chat text or personal identifiers in the evidence.
- Don't throw from `onFraudDetected`.
