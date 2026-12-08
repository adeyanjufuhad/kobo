# Instructions for coding agents

You are working on Kobo, an offline-first campus wallet built in one week for the GDG OAU Builders Jam (7–15 December 2026). Read this whole file before you change anything.

## 1. Read in this order

1. [`RULES.md`](RULES.md), all of it. Every PR is checked against it. Rules have codes (MONEY-2, WEB-5, AI-1…); cite them in your PR when relevant.
2. [`docs/README.md`](docs/README.md) for the map of the docs.
3. The task file your human gives you, e.g. `docs/habeeb/TASK-02-telegram-bot.md`. It is your spec.
4. Every doc listed under **0. Read this first** in that task, before you write code.

If the task and a design doc disagree, the design doc wins. If two design docs disagree, stop and tell your human; don't guess.

## 2. Stay in your lane

Each task has a **Files you own** table. Change only those files. If you need a change somewhere else (another module, `package.json`, a shared schema field), don't make it: list it under **Needs from others** in the PR description and tell your human.

`packages/shared` holds the API contract types. You may **add** to it for endpoints your task owns. Never rename or remove an existing field.

## 3. Before you start coding

```bash
git switch main && git pull
pnpm install
git switch -c <name>/task-<nn>-<short-name>
```

Check the task's **Starts after** line. If a dependency isn't merged yet, the task says what to mock.

## 4. While you work

- Follow the task's numbered sections in order. Each one ends in something you can test.
- Write the tests the task lists. Use `vitest`. Never call Novac, Groq or Telegram from tests (TEST-2).
- Database tests use `TEST_DATABASE_URL` only (TEST-3). See [`docs/TESTING.md`](docs/TESTING.md).
- Generate migrations with `pnpm --filter api db:generate`, never by hand (GIT-5).
- Keep commits small and messages imperative.

## 5. Before you say you're done

```bash
pnpm check     # typecheck + lint + test across the repo
```

Then:

- Tick every box in the task's **Done means** list, in the task file itself.
- Update the status table in `docs/<name>/README.md` and add one line to `CHANGELOG.md`.
- Open the PR using the template. Paste the `pnpm check` output. Fill in **Needs from others** even if it's "Nothing".

## 6. When stuck

Write down what you tried and what you need. Don't invent an endpoint, a table, a Novac field or an env variable to get unstuck. Ask.
