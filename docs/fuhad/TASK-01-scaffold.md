# TASK-01: Monorepo scaffold

**For:** Fuhad · **Branch:** `fuhad/task-01-scaffold` · **Day:** Tue 8 Dec · **Blocks:** everyone, so do it first and merge fast

## Read first

- [ARCHITECTURE.md](../ARCHITECTURE.md) §2 (stack) and §3 (layout)
- [DEVELOPMENT.md](../DEVELOPMENT.md) (scripts)

## Goal

Empty but working apps and packages, so David and Habeeb can start in their own folders the same day.

## Build

```
package.json            pnpm workspaces, scripts from DEVELOPMENT.md
pnpm-workspace.yaml     apps/*, packages/*
tsconfig.base.json      strict, ES2022, moduleResolution "bundler"
.prettierrc, eslint.config.js
apps/web/               Next.js (latest, App Router, TS, Tailwind) via create-next-app; port 3000;
                        app/page.tsx says "Kobo"; app/app/page.tsx is a "use client" page that says "Wallet";
                        next.config.ts rewrites /api/:path* → API_URL; transpilePackages: ["@kobo/engine", "@kobo/shared"];
                        Serwist installed and wired up per its current docs (can be finished in TASK-05)
apps/api/               Hono app: GET /v1/health → { ok: true }; runs locally on :8787 with @hono/node-server; vercel entry in api/index.ts
                        empty module folders from ARCHITECTURE.md §3, each with index.ts
                        drizzle.config.ts pointing at DATABASE_URL, src/db/schema.ts empty
packages/engine/        name @kobo/engine; src/index.ts exporting nothing yet; vitest set up
packages/shared/        name @kobo/shared; src/api.ts (zod), src/money.ts with naira() and formatKobo() and tests
```

## Steps

1. Create the workspace files and the four packages.
2. `pnpm dev` runs web and api together (use `concurrently` or `pnpm -r --parallel dev`).
3. `pnpm test` and `pnpm typecheck` run across all packages and pass.
4. `apps/web` and `apps/api` both import `@kobo/shared` to prove workspace linking works.

## Done when

- [ ] Fresh clone → `pnpm install && pnpm dev` shows the web page and `http://localhost:3000/api/v1/health` returns `{ ok: true }` (through the rewrite)
- [ ] `next build` lists `/` and `/app` as static (`○`)
- [ ] `pnpm typecheck && pnpm test` pass
- [ ] `money.ts` tests: `naira(12.5)` → `1250`, `formatKobo(1_250_000)` → `"₦12,500"`
- [ ] Merged to `main` and the group told

## Don't

- Don't add business logic here. Each module stays an empty `index.ts`.
