# TASK-01: Monorepo scaffold

**Owner:** Fuhad · **Branch:** `fuhad/task-01-scaffold` · **PR title:** `TASK-01: Monorepo scaffold`
**Size:** M (half a day) · **Starts after:** nothing · **Runs in parallel with:** Habeeb TASK-01 (infra) can start Neon/Vercel setup at the same time
**Blocks:** every other task. Merge it on day 1 and tell the group.

## 0. Read this first

1. [RULES.md](../../RULES.md), all of it.
2. [ARCHITECTURE.md](../ARCHITECTURE.md) §2 (stack), §3 (layout and module shape), §7 (Next.js offline rules).
3. [DEVELOPMENT.md](../DEVELOPMENT.md) §3 (scripts) and §5 (conventions).
4. [API.md](../API.md) §1–§2 (base path, error shape).

## The idea in one paragraph

Make an empty Kobo that already runs: a pnpm monorepo with the Next.js web app, the Hono API, the engine and the shared package, all wired together, typechecked, linted and tested. Nothing does anything useful yet, but after this PR David and Habeeb can open their module folders and start, and every later PR only adds files inside its own folder.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `package.json`, `pnpm-workspace.yaml`, `.npmrc`, `.nvmrc` | workspace root, scripts from DEVELOPMENT.md §3, `"packageManager": "pnpm@9.x"`, `engines.node >= 22` |
| `tsconfig.base.json` | `strict`, `noUncheckedIndexedAccess`, `ES2022`, `moduleResolution: "bundler"`, `verbatimModuleSyntax` |
| `eslint.config.js`, `.prettierrc`, `.prettierignore`, `.editorconfig` | flat config; `typescript-eslint` recommended; `eslint-config-next` for web |
| `scripts/check-engine-purity.mjs` | ENG-1 grep (see §5) |
| `apps/web/**` | Next.js app skeleton (§3) |
| `apps/api/**` | Hono app skeleton (§4) except module bodies |
| `packages/engine/{package.json,tsconfig.json,vitest.config.ts,src/index.ts}` | empty engine |
| `packages/shared/**` | `money.ts`, `errors.ts`, `phone.ts`, `api.ts` with health schema, tests |

Don't create `.github/workflows` (Habeeb TASK-01) or any module logic.

## 2. Setup

```bash
git switch main && git pull
git switch -c fuhad/task-01-scaffold
corepack enable && corepack prepare pnpm@9 --activate
```

## 3. The web app (`apps/web`)

1. `pnpm create next-app@latest apps/web --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*"`; then remove its lockfile and git folder so the root workspace owns them.
2. `package.json` name `web`, scripts `dev` (port 3000), `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`).
3. `app/layout.tsx`: `<html lang="en">`, metadata title "Kobo", placeholder for fonts (TASK-04 adds Satoshi via `next/font/local`).
4. `app/page.tsx`: a heading "Kobo" (landing page comes in TASK-04).
5. `app/app/page.tsx`: `"use client"`, shows "Wallet" and calls `GET /api/v1/health` in a `useEffect`, printing `ok` (proves the rewrite).
6. `app/tokens.css`: copy the tokens block from [DESIGN.md](../DESIGN.md) §2 exactly; import in `globals.css`.
7. `next.config.ts`:
   ```ts
   const nextConfig = {
     transpilePackages: ["@kobo/engine", "@kobo/shared"],
     async rewrites() {
       return [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:8787"}/:path*` }];
     },
   };
   ```
   Security headers from [SECURITY.md](../SECURITY.md) §6 go in `headers()`.
8. Install `@serwist/next` and `serwist`; add `app/sw.ts` with the minimal setup from Serwist's current docs, `disable: process.env.NODE_ENV === "development"`. Precaching details come in TASK-05.
9. vitest with `jsdom` and Testing Library, one smoke test rendering the home page.

**Check:** `pnpm --filter web build` lists `/` and `/app` as `○ (Static)`.

## 4. The API (`apps/api`)

1. Dependencies: `hono`, `@hono/node-server`, `@hono/zod-validator`, `zod`, `drizzle-orm`, `postgres` (or `@neondatabase/serverless`; Habeeb confirms in his TASK-01), `drizzle-kit` (dev), `tsx` (dev).
2. `src/app.ts` builds the app:
   ```ts
   export function buildApp() {
     const app = new Hono().basePath("/v1");
     app.onError(errorHandler);          // src/lib/errors.ts, ERR-1
     app.get("/health", (c) => c.json({ ok: true, version: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" }));
     // modules mount here: app.route("/", authRoutes) etc. (each owner adds their line)
     return app;
   }
   ```
3. `src/lib/errors.ts`: `class ApiError extends Error { constructor(public code: ErrorCode, public status: number, message?: string) }`; the handler returns `{ error: { code, message } }`, using the default message from `@kobo/shared/errors` when none is given; unknown errors → `500 { code: "internal" }` with details only in the log.
4. `src/lib/env.ts`: zod schema of every variable in `.env.example`; export `env`. Fields not needed yet are optional for now; each owner tightens theirs.
5. `src/server.ts`: `serve({ fetch: buildApp().fetch, port: 8787 })`. `api/index.ts`: `export default handle(buildApp())` from `hono/vercel`.
6. `src/db/client.ts`, `src/db/schema.ts` (re-exports, empty for now), `drizzle.config.ts` (schema `./src/db/schema.ts`, out `./drizzle`).
7. Module folders from ARCHITECTURE.md §3, each with an `index.ts` containing `export {};`.
8. Scripts: `dev` (`tsx watch src/server.ts`), `build` (`tsc`), `typecheck`, `test`, `db:generate`, `db:migrate`, `db:seed` (empty seed file).

**Check:** `curl localhost:8787/v1/health` → `{"ok":true,...}`.

## 5. The packages

`packages/shared` (`@kobo/shared`):

```ts
// money.ts
export const naira = (n: number): number => Math.round(n * 100);
export function formatKobo(kobo: number): string;   // "₦1,250", "₦1,293.50" (TEXT-4)
// phone.ts
export function normalisePhone(input: string): string | null;  // "0803…" | "803…" | "+234803…" → "+234803…"
// errors.ts
export const ERROR_CODES = { invalid_input: "...", ... } as const;   // every code and default message from API.md §2
export type ErrorCode = keyof typeof ERROR_CODES;
// api.ts
export const HealthResponse = z.object({ ok: z.literal(true), version: z.string() });
```

`packages/engine` (`@kobo/engine`): `package.json` with `"type": "module"`, `exports` pointing at `src/index.ts` (transpiled by Next and run by tsx/vitest), deps `@noble/curves`, `cbor-x`. `src/index.ts`: `export {};`.

`scripts/check-engine-purity.mjs`: fails if any file in `packages/engine/src` matches `from "node:`, `fetch(`, `window.`, `document.`, `localStorage`, `indexedDB`, `Date.now(` or `Math.random(`. Run from `pnpm lint`.

## 6. Root scripts

```json
{
  "dev": "concurrently -n web,api \"pnpm --filter web dev\" \"pnpm --filter api dev\"",
  "build": "pnpm -r build",
  "typecheck": "pnpm -r typecheck",
  "lint": "eslint . && prettier --check . && node scripts/check-engine-purity.mjs",
  "test": "pnpm -r test",
  "check": "pnpm typecheck && pnpm lint && pnpm test",
  "format": "prettier --write ."
}
```

## 7. Tests

- `packages/shared/src/money.test.ts`: `naira(12.5) === 1250`; `formatKobo(1_250_000) === "₦12,500"`; `formatKobo(129_350) === "₦1,293.50"`; `formatKobo(0) === "₦0"`.
- `packages/shared/src/phone.test.ts`: the three accepted forms; `"12345"` → `null`.
- `apps/api/src/app.test.ts`: `GET /v1/health` → 200; unknown route → 404 in the error shape; a route that throws `ApiError("forbidden", 403)` → the default message.
- `apps/web` smoke test.

## Done means

- [x] Fresh clone → `pnpm install && pnpm dev` → http://localhost:3000/app shows "Wallet" and "ok" (through the rewrite)
- [x] `pnpm check` passes
- [x] `pnpm --filter web build` shows `/` and `/app` as static
- [x] `apps/web` and `apps/api` both import `@kobo/shared` (workspace linking proven)
- [x] Adding `Date.now()` to an engine file makes `pnpm lint` fail
- [x] Status table in `docs/fuhad/README.md` updated, one line in `CHANGELOG.md`
- [ ] Merged and the group told

## Don't

- Don't add business logic, tables or endpoints beyond `/v1/health`.
- Don't commit a real `.env`.
- Don't pick UI libraries (no shadcn, no MUI): components come from DESIGN.md.
