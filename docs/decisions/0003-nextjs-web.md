# 0003: Next.js for the website and wallet

**Date:** 8 December 2026. **Decided by:** Fuhad.

## Decision

`apps/web` is a Next.js (App Router) app. It holds both the landing page (`/`) and the wallet (`/app/...`). The API stays a separate Hono app in `apps/api`, reached through a `/api/*` rewrite.

## Why

- The team knows Next.js, and it's good for a fast, shareable landing page.
- One app for landing and wallet keeps design and deploy simple.
- Keeping the API separate means David's and Habeeb's work doesn't depend on Next.js, and the wallet can't accidentally rely on server code.

## The cost, and how we handle it

Next.js leans on the server, but the wallet must run in airplane mode. So the wallet follows strict rules ([ARCHITECTURE.md](../ARCHITECTURE.md) §7): static client pages only, no Server Actions, no middleware, auth in IndexedDB, and Serwist for the service worker. We check that every `/app` route builds as static.

## Rejected

- **Vite + React:** simpler for an offline app, but the team prefers Next.js.
- **Hosting the Hono API inside Next.js route handlers:** possible, but it ties the API's deploy to the web app and blurs ownership.
