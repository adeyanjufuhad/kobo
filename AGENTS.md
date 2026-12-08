# Instructions for coding agents

You are working on Kobo, an offline-first campus wallet built in one week for a hackathon. Read this whole file before you change anything.

## 1. Find your task

1. Read [`docs/README.md`](docs/README.md) for the map of the docs.
2. Your human will name a task, for example "do Habeeb's TASK-02". Open that file in `docs/<name>/`. It is your spec.
3. Read every doc listed under **Read first** in the task before writing code.
4. If the task and a design doc disagree, the design doc wins. Stop and tell your human; do not guess.

## 2. Stay in your lane

Each folder has one owner (table in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §3). Only edit files your task names. If you need a change in someone else's folder, write it down in the PR description under **Needs from others** instead of making it.

The one shared exception is `packages/shared` (API contract types). Add to it; never change or remove an existing field without the owner of that endpoint agreeing.

## 3. Rules that are never broken

1. **Money is an integer number of kobo.** `number` in TypeScript, `bigint` in Postgres. Never floats, never naira with decimals. ₦1 = 100 kobo.
2. **Every money movement is a ledger journal** whose postings sum to zero ([`docs/PAYMENTS.md`](docs/PAYMENTS.md) §2). Never update a balance column directly.
3. **Webhooks and settlement are idempotent.** The same Novac event or payment token arriving twice changes nothing the second time.
4. **The model never moves money.** AI tools are read-only or create drafts. A human taps a confirm button that calls the API directly ([`docs/AI_LAYER.md`](docs/AI_LAYER.md) §1).
5. **Never log or commit secrets**: Novac keys, the issuer private key, device private keys, Anthropic keys, PINs. `.env` is gitignored; add new variables to `.env.example` with a fake value.
6. **The engine is pure.** `packages/engine` has no network, no database and no DOM. It must run the same in the browser and in Node.
7. **Don't invent Novac fields.** Check the Novac docs (links in [`docs/PAYMENTS.md`](docs/PAYMENTS.md) §3) and record what you used in that doc's reference table.

## 4. How to work

- One task = one branch = one PR. Branch name: `<owner>/task-<nn>-<short-name>`, e.g. `david/task-03-novac-topups`.
- Write tests for logic (engine, ledger, settlement, agent tools). Use `vitest`.
- Before you say you're done, run `pnpm typecheck && pnpm test` and paste the result into the PR.
- Tick the **Done when** checklist in the task file in the same PR, and update the status table in `docs/<name>/README.md`.
- Keep the PR small enough to review in 10 minutes. Split if needed.

## 5. When stuck

Write what you tried and what you need in the PR or tell your human. Don't work around a missing contract by inventing an endpoint; ask for it.
