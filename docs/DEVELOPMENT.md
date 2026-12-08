# Development

**Owner:** Habeeb.

## Setup

Needs Node 22 and pnpm 9 (`corepack enable`).

```bash
git clone <repo>
cd kobo
pnpm install
cp .env.example .env        # ask Habeeb for the shared test values
pnpm --filter @kobo/engine keygen   # only if you need your own issuer key locally
pnpm db:migrate
pnpm dev                    # web :3000, api :8787
```

Each person uses their own Neon branch (`dev-fuhad`, `dev-david`, `dev-habeeb`) so migrations don't clash.

## Scripts (root `package.json`)

| Script | Does |
|---|---|
| `pnpm dev` | Runs web and api together |
| `pnpm test` | `vitest run` in every package |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm lint` | ESLint + Prettier check |
| `pnpm db:generate` / `pnpm db:migrate` | Drizzle migrations (api) |

## Branches and PRs

- `main` is always deployable. Vercel deploys it.
- Branch: `<name>/task-<nn>-<short>`, e.g. `fuhad/task-02-engine`.
- PR title: `TASK-02: Offline engine`. Body: what changed, how you tested it (paste `pnpm typecheck && pnpm test` output), **Needs from others**, screenshots for UI.
- One review from a teammate before merge. Reviews are quick: check the **Done when** list and run it.
- CI must be green.

## Conventions

- Money: integer kobo. Helpers in `packages/shared/src/money.ts`: `naira(500) → 50_000`, `formatKobo(50_000) → "₦500"`.
- Time: unix seconds in the engine and tokens; `timestamptz` in the database.
- IDs: uuid v7 for rows; random bytes for allowance and request ids.
- Errors: throw `ApiError(code, message, status)`; the error middleware formats it.
- Files: kebab-case. Modules export from `index.ts` only.
- Commits: short imperative, e.g. "Add settlement double-spend check".

## Testing the offline flow on your laptop

1. Open the web app in two browser profiles (student and vendor).
2. In DevTools → Network, set **Offline** on both.
3. Vendor: Receive → enter amount → the request QR is also shown as text with a **Copy** button in dev mode.
4. Student: Pay → **Paste code** (dev only) instead of the camera.
5. Turn the network back on in one profile and watch it sync.

On real phones, serve over HTTPS (Vercel preview) because the camera needs a secure origin.

**The service worker only behaves like production in a production build.** To test offline properly on your laptop, run `pnpm --filter web build && pnpm --filter web start`, not `next dev`. Serwist is usually disabled in dev so it doesn't cache stale code.
