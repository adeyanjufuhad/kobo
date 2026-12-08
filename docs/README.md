# Kobo docs

Read [RULES.md](../RULES.md) first, then the product, then the architecture, then your own folder. Coding agents also read [AGENTS.md](../AGENTS.md).

## Product and plan

| Doc | What it covers | Owner |
|---|---|---|
| [PRODUCT.md](PRODUCT.md) | Problem, people, scope, business model, agents, honest limits | Fuhad |
| [ROADMAP.md](ROADMAP.md) | Milestones, day-by-day plan, dependencies, risks, cut list | Fuhad |
| [DEMO.md](DEMO.md) | Run sheet, staged double spend, fallbacks, judge questions | Fuhad |

## How it's built

| Doc | What it covers | Owner |
|---|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Stack, repo layout, module rules, internal contracts, flows, Next.js offline rules | Fuhad |
| [OFFLINE_PROTOCOL.md](OFFLINE_PROTOCOL.md) | Allowances, payment tokens, QR, verification, double spend, test vectors | Fuhad |
| [PAYMENTS.md](PAYMENTS.md) | Ledger, Novac top-ups, settlement, payouts, fraud cover, fees | David |
| [AI_LAYER.md](AI_LAYER.md) | Groq setup, Telegram assistant, tools, fraud agent, nudges, evals | Habeeb |
| [API.md](API.md) | Every endpoint, request and response, error codes | David, Habeeb |
| [DATA_MODEL.md](DATA_MODEL.md) | Every table, index and migration order | David, Habeeb |
| [SECURITY.md](SECURITY.md) | Threats, secrets, PINs, logging, privacy | Everyone |

## How it looks

| Doc | What it covers | Owner |
|---|---|---|
| [DESIGN.md](DESIGN.md) | Design system: tokens, type, components, motion, writing, what Lumo taught us | Fuhad |
| [SCREENS.md](SCREENS.md) | Every wallet and admin screen: route, copy, states, API calls | Fuhad |
| [prompts/](prompts/README.md) | One brief per landing page section | Fuhad |

## How we work

| Doc | What it covers | Owner |
|---|---|---|
| [DEVELOPMENT.md](DEVELOPMENT.md) | Setup, scripts, branches, PRs, conventions, Windows notes | Habeeb |
| [TESTING.md](TESTING.md) | Test layers, test database, fixtures, mocks, offline e2e | Habeeb |
| [DEPLOY.md](DEPLOY.md) | Vercel projects, env matrix, Neon, webhooks, crons, rollback | Habeeb |
| [decisions/](decisions/README.md) | Short records of the big choices and why | Whoever made the choice |

## Task folders

| Person | Owns | Tasks |
|---|---|---|
| Fuhad | Engine, web app, landing page | [fuhad/](fuhad/README.md) |
| David | API money side: auth, ledger, Novac, settlement, payouts | [david/](david/README.md) |
| Habeeb | AI layer, Telegram bot, fraud review, nudges, infra | [habeeb/](habeeb/README.md) |

Each task file is written so you, or the coding agent you hand it to, can do it without asking. If something is missing or wrong, fix the doc in the same PR (DOC-1).
