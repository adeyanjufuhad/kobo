# Kobo docs

Start with the product, then the architecture, then your own folder.

## Design docs

| Doc | What it covers | Owner |
|---|---|---|
| [PRODUCT.md](PRODUCT.md) | The problem, who it's for, the pitch, the demo script | Fuhad |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Stack, repo layout, who owns what, the API contract | Fuhad |
| [OFFLINE_PROTOCOL.md](OFFLINE_PROTOCOL.md) | How a payment works with no network: allowances, tokens, QR, double-spend | Fuhad |
| [PAYMENTS.md](PAYMENTS.md) | The ledger, Novac top-ups, settlement, payouts | David |
| [AI_LAYER.md](AI_LAYER.md) | The Telegram agent, fraud review, nudges, cost limits | Habeeb |
| [DESIGN.md](DESIGN.md) | Screens, the landing page, look and feel | Fuhad |
| [ROADMAP.md](ROADMAP.md) | Day-by-day plan to 15 December | Fuhad |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Setup, branches, PRs, tests, conventions | Habeeb |
| [decisions/](decisions/) | Short records of the big choices and why | Whoever made the choice |

## Task folders

| Person | Owns | Tasks |
|---|---|---|
| Fuhad | Engine, web app, landing page | [fuhad/](fuhad/README.md) |
| David | API core: accounts, ledger, Novac, settlement, payouts | [david/](david/README.md) |
| Habeeb | AI layer, Telegram agent, fraud review, infra | [habeeb/](habeeb/README.md) |

Each task file is written so you, or the coding agent you hand it to, can do it without asking. If something is missing, fix the doc in the same PR.
