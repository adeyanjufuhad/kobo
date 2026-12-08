# TASK-01: Infra, CI and deploy

**Owner:** Habeeb · **Branch:** `habeeb/task-01-infra` · **PR title:** `TASK-01: CI, Vercel and Neon`
**Size:** M (1 day across Tue–Wed) · **Starts after:** accounts can be made at once; the PR needs Fuhad TASK-01 merged
**Runs in parallel with:** Fuhad TASK-01/02, David TASK-01 · **Unblocks:** everyone's preview URLs and databases

## 0. Read this first

1. [RULES.md](../../RULES.md) SEC-1, GIT-4.
2. [DEPLOY.md](../DEPLOY.md), all of it. It is the spec.
3. [DEVELOPMENT.md](../DEVELOPMENT.md) §2, §3.
4. [TESTING.md](../TESTING.md) §2 (test databases in CI).
5. [SECURITY.md](../SECURITY.md) §3 (secrets).

## The idea in one paragraph

Give the team a place to run: every PR gets a CI check and a preview URL, `main` deploys itself to the demo URL, migrations run automatically, everyone has their own database branch, and secrets reach the people who need them without ever touching git or the group chat. Also create the outside accounts the others depend on (Telegram bot, Groq keys) on day 1.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `.github/workflows/ci.yml` | install → typecheck → lint → test, with a Postgres service for `TEST_DATABASE_URL` |
| `.github/workflows/migrate.yml` | `db:migrate` against Neon `preview` on PRs touching `apps/api/drizzle/**`, against `main` on push to `main` |
| `.github/CODEOWNERS` | `apps/web` and `packages/engine` → Fuhad; `apps/api/src/modules/{auth,ledger,payments,allowances,settlement,payouts}` → David; `apps/api/src/modules/{ai,bot,fraud,nudges}`, `.github` → Habeeb |
| `apps/api/vercel.json` | crons from DEPLOY.md §6, function settings |
| `apps/api/src/lib/crons.ts` | `cronAuth` middleware (`Authorization: Bearer CRON_SECRET`), GET and POST both allowed |
| `apps/api/src/lib/logger.ts` | JSON logger with request id; redacts keys listed in SECURITY.md §5 |
| `docs/DEPLOY.md`, `docs/DEVELOPMENT.md` | correct anything that turned out different |

## 2. Accounts (day 1, before code)

1. **Neon:** project `kobo`; branches `main`, `preview`, `dev-fuhad`, `dev-david`, `dev-habeeb`. Pooled URLs for the app; direct URLs for migrations if Neon recommends.
2. **Vercel:** `kobo-web` (root `apps/web`) and `kobo-api` (root `apps/api`) from the GitHub repo; settings in DEPLOY.md §1. Env per DEPLOY.md §3. Fuhad pastes the issuer key pair himself (SECURITY.md §3).
3. **Telegram:** @BotFather → `/newbot` → name "Kobo", username like `KoboCampusBot`; `/setprivacy` enabled; `/setcommands` with the list in AI_LAYER.md §4.2. Also one test bot per developer.
4. **Groq:** two orgs at console.groq.com, one key each: production and dev (AI-6). Record the org limits page values in AI_LAYER.md §2.
5. Share values with each person one-to-one (password manager or direct message), never in the group or git.

## 3. CI

```yaml
# .github/workflows/ci.yml (outline)
on: { pull_request: {}, push: { branches: [main] } }
jobs:
  check:
    runs-on: ubuntu-latest
    services:
      postgres: { image: postgres:16, env: { POSTGRES_PASSWORD: kobo }, ports: ["5432:5432"],
                  options: --health-cmd pg_isready --health-interval 5s }
    env:
      TEST_DATABASE_URL: postgres://postgres:kobo@localhost:5432/postgres
      JWT_SECRET: ci-only-secret-not-real
      ISSUER_PRIVATE_KEY: "0101010101010101010101010101010101010101010101010101010101010101"
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4 with node 22 and pnpm cache
      - run: pnpm install --frozen-lockfile
      - run: pnpm check
```

No Novac, Groq or Telegram secrets in CI (TEST-2). Branch protection on `main`: CI required, one review, no direct pushes (GIT-4).

## 4. Deploy, migrations and crons

1. Both projects deploy `main` to production and every PR to preview. Web previews use `API_URL` of the `preview` API deployment.
2. `migrate.yml` as above, using a `NEON_DATABASE_URL_*` GitHub secret per target.
3. `apps/api/vercel.json` crons from DEPLOY.md §6. Check which plan we're on; if Hobby, keep only daily crons and note it in DEPLOY.md.
4. `cronAuth` and `logger` in `src/lib`. Tell David and Fuhad to use the logger.

## 5. Checks

- Open a test PR: CI runs and the Vercel bot comments two preview links.
- `curl https://<kobo-web>/api/v1/health` → `{ "ok": true, ... }` on production.
- `curl -X POST https://<kobo-api>/v1/cron/nudges` without the secret → 401.
- `git log -p | grep -iE "gsk_|sk_live|BEGIN PRIVATE|bot[0-9]{8,}:"` finds nothing.

## Done means

- [ ] All accounts from §2 exist; everyone has their values (confirmed in the group, values not posted)
- [ ] CI required on `main`, runs `pnpm check` with a real Postgres
- [ ] Previews and production deploy automatically; health works through the web rewrite
- [ ] Migrations run from the workflow
- [ ] Crons configured and protected
- [ ] DEPLOY.md and DEVELOPMENT.md match reality
- [ ] README status + CHANGELOG updated

## Don't

- Don't put any secret in workflow files, `vercel.json` or docs.
- Don't give the production Groq key to anyone's laptop.
