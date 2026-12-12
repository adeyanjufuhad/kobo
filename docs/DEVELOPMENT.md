# Development

**Owner:** Habeeb. **Rules:** GIT-1 to GIT-6, TEST-1 to TEST-3, DOC-1.

How to get Kobo running on your machine, how we branch and review, and the conventions every package follows.

---

## 1. Tools

| Tool | Version | Notes |
|---|---|---|
| Node | 22 LTS | `node -v` |
| pnpm | 9 | `corepack enable && corepack prepare pnpm@9 --activate` |
| Git | any recent | set `core.autocrlf=input` on Windows (§7) |
| Docker Desktop | optional | for the test database ([TESTING.md](TESTING.md) §2) |
| A phone with Chrome | Android preferred | for camera and install testing |
| Telegram | app or web | your own test bot from @BotFather |

## 2. First run

```bash
git clone https://github.com/adeyanjufuhad/kobo.git
cd kobo
pnpm install
cp .env.example .env                 # then fill in values Habeeb shares privately
pnpm --filter @kobo/engine keygen    # optional: your own local issuer key pair
pnpm --filter api db:migrate
DEMO_SEED=1 pnpm --filter api db:seed
pnpm dev                             # web :3000, api :8787
```

Open http://localhost:3000. Seeded logins are printed by the seed script (test PINs only, never real ones).

Each person has their own Neon branch (`dev-fuhad`, `dev-david`, `dev-habeeb`) so migrations don't clash. Tests use a separate `TEST_DATABASE_URL` (TEST-3).

## 3. Scripts

Root `package.json`:

| Script | Does |
|---|---|
| `pnpm dev` | web and api together (`concurrently`) |
| `pnpm build` | builds every package and app |
| `pnpm typecheck` | `tsc --noEmit` everywhere |
| `pnpm lint` | ESLint + Prettier check, plus the engine purity grep (ENG-1) |
| `pnpm test` | `vitest run` everywhere |
| `pnpm check` | typecheck + lint + test. **Run before every PR.** |
| `pnpm format` | Prettier write |

Per package:

| Script | Does |
|---|---|
| `pnpm --filter api db:generate` | Drizzle migration from schema changes (GIT-5) |
| `pnpm --filter api db:migrate` | apply migrations to `DATABASE_URL` |
| `pnpm --filter api db:seed` | system accounts; demo users with `DEMO_SEED=1` |
| `pnpm --filter api bot:dev` | Telegram bot with long polling (no webhook needed) |
| `pnpm --filter api cron <name>` | run a cron job once locally |
| `pnpm --filter @kobo/engine keygen` | prints a new issuer key pair |
| `pnpm --filter @kobo/engine vectors` | regenerates test vectors (only on a version bump, ENG-5) |
| `pnpm --filter web e2e` | Playwright offline test ([TESTING.md](TESTING.md) §6) |

## 4. Branches, commits and PRs

1. `git switch main && git pull && pnpm install`
2. `git switch -c <name>/task-<nn>-<short-name>` (GIT-1)
3. Small commits, imperative messages: "Add settlement double-spend check".
4. `pnpm check` green.
5. Tick **Done means** in your task file, update your folder README status, add a line to `CHANGELOG.md`.
6. Open the PR with the template (`.github/pull_request_template.md`), paste `pnpm check` output, fill **Needs from others**, add screenshots for UI.
7. One teammate reviews: they read the task's **Done means** and try it. Aim to review within 3 hours during the Jam.
8. Squash merge. Delete the branch.

No branch lives more than two days. Merge something every day.

## 5. Conventions

- **Money:** integer kobo (MONEY-1). `naira(500) → 50_000`, `formatKobo(50_000) → "₦500"` from `@kobo/shared/money`.
- **Time:** unix seconds in the engine; `timestamptz` in Postgres; ISO strings in JSON. Display in Africa/Lagos.
- **Ids:** uuid v7 for rows; random bytes for allowance (16) and request (8) ids.
- **Errors:** `throw new ApiError(code, status, message?)`; the error middleware formats it (ERR-1).
- **Files:** kebab-case for files, PascalCase for React components, one component per file.
- **Modules:** `apps/api/src/modules/<name>/{schema,service,routes,index}.ts` + colocated tests. Import other modules only through their `index.ts` ([ARCHITECTURE.md](ARCHITECTURE.md) §4).
- **Validation:** zod schemas from `@kobo/shared` on both sides.
- **Imports:** `@kobo/engine`, `@kobo/shared`; no deep imports into another package's `src`.

## 6. Testing offline on a laptop

1. `pnpm --filter web build && pnpm --filter web start` (the service worker only runs in a production build; `next dev` disables Serwist so it doesn't cache stale code).
2. Open two browser profiles: student and vendor.
3. DevTools → Network → **Offline** on both.
4. Vendor: Receive → amount → the QR text has a **Copy** button in dev builds.
5. Student: Pay → **Paste code** (dev builds only) instead of the camera.
6. Turn the network back on in one profile and watch it sync.

Build with `NEXT_PUBLIC_DEMO=1` to get **Copy** / **Paste code**, the `window.__koboTestScan` e2e hook and `/dev/cheat` in a production build; without it none of them ship.

Serwist setup notes (Next.js 16, `@serwist/next` 9, webpack build):

- `next.config.ts` adds every `app/app/**/page.tsx` route, `/`, the metadata files and every file in `public/` to the precache. Serwist's own public glob didn't pick up `public/` here.
- `reloadOnOnline` is off: Serwist's default reloads the page when the signal returns, which would wipe a QR mid-payment.
- `skipWaiting` is off: a new worker waits until the person taps **Reload** in `UpdateToast`, which is hidden while a QR is on screen.
- `/dev/cheat` is `app/dev/cheat/page.demo.tsx`; `pageExtensions` only includes `demo.tsx` when `NEXT_PUBLIC_DEMO=1`.
- To check offline for real: load `/app` once, stop `next start`, then open `/app` in a new tab.

On real phones, use the Vercel preview URL (the camera needs HTTPS). For a local build on a phone, `pnpm dlx localtunnel --port 3000` or Chrome's USB port forwarding (`chrome://inspect`).

## 7. Windows notes

- Use Git Bash or PowerShell 7. Scripts avoid `rm -rf` and inline env vars; use `cross-env` where needed (`DEMO_SEED=1 …` above works in Git Bash; in PowerShell set `$env:DEMO_SEED=1` first).
- `git config --global core.autocrlf input` so Prettier and git agree on line endings.
- If argon2 fails to install, the API falls back to bcrypt automatically (SEC-3); no action needed.
- Docker Desktop needs WSL 2.

## 8. Getting help

Blocked for more than an hour: post in the group with what you tried, the error, and what you need. Don't invent an endpoint, table, Novac field or env variable to get unstuck (AGENTS.md §6).
