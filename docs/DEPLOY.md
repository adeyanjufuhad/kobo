# Deploy

**Owner:** Habeeb (infra), with David for Novac and Fuhad for the issuer key and web project.

Two Vercel projects from one repo, one Neon database with branches, Vercel Cron for scheduled jobs.

---

## 1. Projects

| Vercel project | Root directory | Framework                                             | Domain                                                      |
| -------------- | -------------- | ----------------------------------------------------- | ----------------------------------------------------------- |
| `kobo-web`     | `apps/web`     | Next.js                                               | `kobo-<team>.vercel.app` (or a custom domain if we get one) |
| `kobo-api`     | `apps/api`     | Other: prebuilt with the Build Output API (see below) | `kobo-api-chi.vercel.app`                                   |

Both: install command `pnpm install --frozen-lockfile` at the repo root, Node 22. Turn on "Include files outside the root directory" so workspace packages build.

`kobo-web` rewrites `/api/:path*` to `${API_URL}/:path*` in `next.config.ts`, so the browser only ever talks to its own origin (CSP `connect-src 'self'`).

**How `kobo-api` deploys.** The workspace packages ship TypeScript source with extensionless imports, which Vercel's Node builder doesn't bundle, and `vercel build` fails on Windows (symlinks). So the API is bundled by `apps/api/scripts/build-vercel.mjs` (esbuild) into `.vercel/output` (one Node function serving every path, plus the crons) and uploaded as is:

```bash
cd apps/api
pnpm build:vercel
vercel deploy --prebuilt --prod   # apps/api is linked to the kobo-api project
```

`argon2` stays out of the bundle (native); auth falls back to `bcryptjs` there. Environment variables are read at request time, but Vercel applies new ones only to new deployments: redeploy after changing them.

## 2. Environments

|          | Local                          | Preview (every PR)             | Production (`main`)                          |
| -------- | ------------------------------ | ------------------------------ | -------------------------------------------- |
| Database | your own Neon branch or Docker | Neon branch `preview` (shared) | Neon `main`                                  |
| Novac    | test keys                      | test keys                      | **live keys** (§5.1) |
| Groq     | dev key                        | dev key                        | prod key                                     |
| Telegram | your own test bot (BotFather)  | none (webhook not set)         | `@KoboCampusBot` (name to confirm)           |
| Crons    | run by hand with curl          | off                            | on                                           |

## 3. Environment variables

| Variable                                                                         | kobo-api | kobo-web | Notes                                      |
| -------------------------------------------------------------------------------- | -------- | -------- | ------------------------------------------ |
| `DATABASE_URL`                                                                   | ✔        |          | pooled Neon URL                            |
| `JWT_SECRET`                                                                     | ✔        |          | 32+ random bytes                           |
| `ISSUER_PRIVATE_KEY`                                                             | ✔        |          | 64 hex, Production and Preview different   |
| `NEXT_PUBLIC_ISSUER_PUBLIC_KEY`                                                  |          | ✔        | must match the API's private key           |
| `API_URL`                                                                        |          | ✔        | used by the rewrite                        |
| `WEB_URL`                                                                        | ✔        |          | for links in bot messages                  |
| `NOVAC_PUBLIC_KEY`, `NOVAC_SECRET_KEY`, `NOVAC_WEBHOOK_SECRET`, `NOVAC_BASE_URL` | ✔        |          | live in Production, test elsewhere; §5.1   |
| `LIVE_PAYOUTS`                                                                   | ✔        |          | `1` only once Novac approves our IP; §5.1  |
| `GROQ_API_KEY`, `AI_MODEL_CHAT`, `AI_MODEL_FRAUD`, `AI_DAILY_MESSAGE_LIMIT`      | ✔        |          |                                            |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`                                  | ✔        |          |                                            |
| `CRON_SECRET`                                                                    | ✔        |          | Vercel sends it as `Authorization: Bearer` |

The API validates its env with zod at startup (`apps/api/src/env.ts`) and refuses to boot with a missing or malformed value.

## 4. Database

```bash
pnpm --filter api db:migrate        # uses DATABASE_URL
pnpm --filter api db:seed           # system accounts, demo users (DEMO_SEED=1 only)
```

Migrations run from a GitHub Action on push to `main` (`.github/workflows/migrate.yml`) before Vercel promotes the deploy; Preview uses the `preview` branch and the same action on PRs that touch `drizzle/`.

## 5. Webhooks

**Novac:** Novac doesn't sign webhooks (PAYMENTS.md §3.1), so we put our own secret in the URL.

0. Set `NOVAC_SECRET_KEY` (the **test** secret key from Novac → Settings → API settings) on the kobo-api Vercel project. Without it every Novac call fails with "Our payment partner isn't answering" and the log says `NOVAC_SECRET_KEY is not set`. `NOVAC_BASE_URL` is optional (defaults to `https://api.novacpayment.com`).
1. Make a long random secret, e.g. `openssl rand -hex 24`, and set it as `NOVAC_WEBHOOK_SECRET` on the kobo-api Vercel project. Redeploy.
2. In the Novac dashboard (<https://app.novacpayment.com>) go to **Settings → API settings**. Test and live have separate webhook URLs; set the **test** one to `https://<kobo-api>/v1/webhooks/novac?key=<NOVAC_WEBHOOK_SECRET>`.
3. Without `NOVAC_WEBHOOK_SECRET`, the API accepts webhooks only from Novac's documented IP, `18.233.137.110`.
4. Either way, a top-up is credited only after `GET /api/v1/transaction/{ref}/verify` confirms it. A webhook that fails is stored with its error; an admin replays it with `POST /v1/admin/novac-events/:id/replay`.

**Telegram:** after each production deploy that changes the bot URL (normally only once):

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d url="https://<kobo-api>/v1/bot/telegram" \
  -d secret_token="$TELEGRAM_WEBHOOK_SECRET" \
  -d allowed_updates='["message","callback_query"]'
```

Check with `getWebhookInfo`. For local work use long polling: `pnpm --filter api bot:dev`.

### 5.1 Going live with Novac

The order matters: the old database holds demo money, which must never meet live keys.

1. **Empty database.** Make a new database, run the migrations and `db:seed` **without** `DEMO_SEED` (system accounts only). Point `DATABASE_URL` at it and redeploy. Keep the old one for local demos.
2. **Webhook.** In Novac's dashboard set the **live** webhook URL to `https://<kobo-api>/v1/webhooks/novac?key=<NOVAC_WEBHOOK_SECRET>`.
3. **Keys.** Set `NOVAC_PUBLIC_KEY` and `NOVAC_SECRET_KEY` to the live pair, both at once, and redeploy. `GET /v1/health` must say `"novac": "live"`. `"mixed"` means one is still a test key; Kobo won't call Novac until it's fixed.
4. **Prove it** with one ₦100 card top-up: one `card_paid` event with no error, one journal, ledger total 0.
5. **Cash-outs stay paused.** Novac only accepts live payouts from a server IP approved by support@novacpayment.com, and our Vercel plan has no fixed IP. Once there is a fixed, approved IP, set `LIVE_PAYOUTS=1`, redeploy, and try ₦500 first. Until then money leaves only by hand from Novac's dashboard.

To go back: restore the test keys **and** the old `DATABASE_URL` together.

## 6. Crons

The crons are written into `.vercel/output/config.json` by `apps/api/scripts/build-vercel.mjs` (there is no `vercel.json`). We're on the Vercel Hobby plan, which allows daily crons only:

| Path                           | Schedule (UTC) | Notes                                                                                |
| ------------------------------ | -------------- | ------------------------------------------------------------------------------------ |
| `/v1/cron/release-allowances`  | `0 2 * * *`    |                                                                                      |
| `/v1/cron/cleanup`             | `30 2 * * *`   |                                                                                      |
| `/v1/cron/retry-fraud-reviews` | `45 2 * * *`   | Opening the admin Open list also retries pending reviews                             |
| `/v1/cron/poll-payouts`        | `0 3 * * *`    | Payouts settle by Novac's webhook; this daily poll only catches one Novac never sent |
| `/v1/cron/nudges`              | `0 6 * * *`    | 07:00 Lagos; one nudge per person per day, no model call                             |

Times are UTC (06:00 UTC = 07:00 Lagos). Vercel Cron sends `GET`; the cron routes accept both `GET` and `POST` with `Authorization: Bearer <CRON_SECRET>`, so any of them can be run by hand during the demo.

## 7. Release and rollback

- `main` is always deployable. Merge only green PRs.
- Feature freeze: Sunday 14 December 18:00. After that, only fixes from the demo checklist.
- Rollback: Vercel → Deployments → previous → Promote. Database migrations are additive only during the Jam (no drops), so old code still runs on the new schema.
- Before the demo: production deploy tagged `demo-v1` (`git tag demo-v1 && git push --tags`).
