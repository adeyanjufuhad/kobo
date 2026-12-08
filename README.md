# Kobo

**Payments that don't need data.**

Kobo is a campus wallet that works with no internet and no network. A student tops up while online, then pays the buttery, the printer or the keke driver by showing a QR code, even in airplane mode. The vendor's phone checks the payment on the spot without going online. When either phone reconnects, the payment settles and the vendor is paid to their bank through **Novac**.

Built for the GDG OAU Builders Jam (7–15 December 2026) by Fuhad, David and Habeeb.

## Where to start

| You are | Read |
|---|---|
| New to the project | [`RULES.md`](RULES.md), [`docs/PRODUCT.md`](docs/PRODUCT.md), then [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| Picking up work | Your folder in [`docs/`](docs/README.md): `fuhad/`, `david/` or `habeeb/` |
| Building UI | [`docs/DESIGN.md`](docs/DESIGN.md), [`docs/SCREENS.md`](docs/SCREENS.md), [`docs/prompts/`](docs/prompts/README.md) |
| Preparing the demo | [`docs/DEMO.md`](docs/DEMO.md) |
| A coding agent | [`AGENTS.md`](AGENTS.md) first, always |

## The parts

| Part | Folder | Owner |
|---|---|---|
| Offline payment engine | `packages/engine` | Fuhad |
| Web app (Next.js PWA) and landing page | `apps/web` | Fuhad |
| API: accounts, ledger, Novac, settlement, payouts | `apps/api` (core modules) | David |
| AI layer: Telegram agent, fraud review, nudges; infra | `apps/api` (ai modules), deploy | Habeeb |

## Run it

See [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md). Short version once the scaffold exists:

```bash
pnpm install
cp .env.example .env   # fill in values
pnpm dev               # web on :3000, api on :8787
pnpm check             # typecheck + lint + test, before every PR
```
