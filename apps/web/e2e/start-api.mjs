// Starts the local Hono API against the throwaway TEST_DATABASE_URL for Playwright e2e tests.
// Never uses DATABASE_URL, Novac, Groq or Telegram (TEST-2, TEST-3, SEC-1).
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_TEST_DB = "postgres://postgres:kobo@localhost:5433/postgres";
// Engine test vector issuer key (docs/TESTING.md §3, packages/engine/test/vectors.json).
const E2E_ISSUER_PRIVATE_KEY = "01".repeat(32);
const E2E_JWT_SECRET = "kobo-e2e-test-jwt-secret-not-for-production";
const E2E_PIN = process.env.DEMO_PIN?.trim() || "1357";

const repoRoot = resolve(import.meta.dirname, "../../..");

/** Read one key from the repo .env without loading secrets into process.env. */
function readEnvKey(file, key) {
  if (!existsSync(file)) return undefined;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq).trim() !== key) continue;
    return trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return undefined;
}

const envFile = resolve(repoRoot, ".env");
const testDbUrl =
  process.env.TEST_DATABASE_URL?.trim() ||
  readEnvKey(envFile, "TEST_DATABASE_URL") ||
  DEFAULT_TEST_DB;
const devDbUrl = process.env.DATABASE_URL?.trim() || readEnvKey(envFile, "DATABASE_URL");
if (devDbUrl && testDbUrl === devDbUrl) {
  console.error("[e2e-api] Refusing to run: TEST_DATABASE_URL must not equal DATABASE_URL.");
  process.exit(1);
}

const apiDir = resolve(repoRoot, "apps/api");
const tsxCli = resolve(apiDir, "node_modules/tsx/dist/cli.mjs");

// Clean env: only OS essentials + local test DB + deterministic test secrets.
// No Novac, Groq, Telegram or production credentials are passed through.
const baseEnv = {
  PATH: process.env.PATH ?? "",
  SystemRoot: process.env.SystemRoot ?? "",
  SYSTEMROOT: process.env.SYSTEMROOT ?? "",
  COMSPEC: process.env.COMSPEC ?? "",
  HOME: process.env.HOME ?? "",
  USERPROFILE: process.env.USERPROFILE ?? "",
  TEMP: process.env.TEMP ?? "",
  TMP: process.env.TMP ?? "",
  NODE_ENV: "test",
};

function runTsx(args, extraEnv) {
  execFileSync(process.execPath, [tsxCli, ...args], {
    cwd: apiDir,
    stdio: "inherit",
    env: { ...baseEnv, ...extraEnv },
  });
}

// 1. Reset schema & run all migrations on TEST_DATABASE_URL (via apps/api/test/setup.ts).
runTsx(
  [
    "-e",
    "import setup from './test/setup'; setup().catch((e) => { console.error(e); process.exit(1); });",
  ],
  {
    TEST_DATABASE_URL: testDbUrl,
    DATABASE_URL: "",
  },
);

// 2. Seed demo users (Tolu 8100000001 with ₦5,000, Mama Tolu 8100000002) without reading .env.
const runtimeEnv = {
  ...baseEnv,
  DATABASE_URL: testDbUrl,
  TEST_DATABASE_URL: testDbUrl,
  ISSUER_PRIVATE_KEY: process.env.ISSUER_PRIVATE_KEY?.trim() || E2E_ISSUER_PRIVATE_KEY,
  JWT_SECRET: E2E_JWT_SECRET,
  DEMO_SEED: "1",
  DEMO_PIN: E2E_PIN,
};
runTsx(["src/db/seed.ts"], runtimeEnv);

// 3. Start the Hono API server on :8787.
const server = spawn(process.execPath, [tsxCli, "src/server.ts"], {
  cwd: apiDir,
  stdio: "inherit",
  env: runtimeEnv,
});

const stop = () => {
  if (!server.killed) server.kill("SIGTERM");
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", (code) => process.exit(code ?? 0));
