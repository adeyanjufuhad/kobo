// Builds the API for Vercel's Build Output API (v3): one bundled Node function that serves every
// path, plus the crons. Bundling is needed because the workspace packages ship TypeScript
// source. Run from apps/api: `pnpm build:vercel`, then `vercel deploy --prebuilt`.
// argon2 is native, so it stays out of the bundle; auth falls back to bcryptjs without it.
import { build } from "esbuild";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

const out = ".vercel/output";
const fn = `${out}/functions/index.func`;
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });

await build({
  entryPoints: ["api/index.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: `${fn}/index.mjs`,
  external: ["argon2"],
  // Some CommonJS dependencies call require(); give the ESM bundle one.
  banner: {
    js: "import { createRequire as __koboCreateRequire } from 'node:module'; const require = __koboCreateRequire(import.meta.url);",
  },
  legalComments: "none",
  logLevel: "warning",
});

writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({
    runtime: "nodejs22.x",
    handler: "index.mjs",
    launcherType: "Nodejs",
    shouldAddHelpers: false,
    supportsResponseStreaming: true,
  }),
);
writeFileSync(`${fn}/package.json`, JSON.stringify({ type: "module" }));

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [{ src: "/(.*)", dest: "/index" }],
      // DEPLOY.md §6, UTC. Only crons whose routes exist; others are added with their modules.
      crons: [
        { path: "/v1/cron/release-allowances", schedule: "0 2 * * *" },
        { path: "/v1/cron/cleanup", schedule: "30 2 * * *" },
        // Hobby allows daily crons only; opening the admin Open list also retries (DEPLOY.md §6).
        { path: "/v1/cron/retry-fraud-reviews", schedule: "45 2 * * *" },
        // Payouts settle by webhook; this daily poll only catches one Novac never sent.
        { path: "/v1/cron/poll-payouts", schedule: "0 3 * * *" },
        // 07:00 Lagos: one short Telegram nudge per person when a rule matches (no model call).
        { path: "/v1/cron/nudges", schedule: "0 6 * * *" },
      ],
    },
    null,
    2,
  ),
);
console.log(`[build-vercel] wrote ${out}`);
