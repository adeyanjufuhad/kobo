# TASK-01: Infra, CI and deploy

**For:** Habeeb · **Branch:** `habeeb/task-01-infra` · **Days:** Tue 8 – Wed 9 · **Depends on:** Fuhad TASK-01 (scaffold) · **Unblocks:** everyone's previews and databases

## Read first

- [ARCHITECTURE.md](../ARCHITECTURE.md) §2 and §6
- [DEVELOPMENT.md](../DEVELOPMENT.md)

## Goal

Every PR gets a preview URL and a green or red CI check; `main` deploys to the demo URL; everyone has their own database branch.

## Build

```
.github/workflows/ci.yml     pnpm install → typecheck → test → lint, on every PR and on main
                             also: grep that packages/engine has no node:/fetch/window/Date.now
vercel.json                  web as static (apps/web/dist), api as functions (apps/api/api/index.ts) under /api,
                             cron entries for /v1/cron/nudges (07:00 WAT) and /v1/cron/release-allowances (daily)
docs/DEVELOPMENT.md          update anything that turned out different
```

## Steps

1. Neon: project `kobo`, branches `main`, `preview`, `dev-fuhad`, `dev-david`, `dev-habeeb`.
2. Vercel: one project from this repo. Env vars per environment from `.env.example`. Production domain like `kobo-oau.vercel.app`.
3. Generate the issuer key pair (`pnpm --filter @kobo/engine keygen` once Fuhad's TASK-02 exists; until then any Ed25519 hex pair). Set `ISSUER_PRIVATE_KEY` in the API env and `VITE_ISSUER_PUBLIC_KEY` in the web env.
4. CI workflow as above. Make it required on `main` in branch protection.
5. Vercel Cron for the two cron routes, sending `CRON_SECRET`.
6. Share secrets with the team through a password manager or one-to-one, never in the group or git.

## Done when

- [ ] Opening a PR runs CI and posts a Vercel preview link
- [ ] `main` deploys automatically; `/api/v1/health` returns `{ ok: true }` on the demo URL
- [ ] Each person can connect to their own Neon branch
- [ ] No secret appears in git history (`git log -p | grep -i "sk-\|secret"` finds only `.env.example` placeholders)
