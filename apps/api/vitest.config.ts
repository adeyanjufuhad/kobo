import { defineConfig } from "vitest/config";

/** Tests that really save rows, because they need several transactions at once (TESTING.md §2). */
const COMMITTED = "**/*.committed.test.ts";

const shared = {
  environment: "node" as const,
  testTimeout: 30_000,
  hookTimeout: 30_000,
};

const env = {
  // TEST-2: no test may reach Groq, even when the repo .env holds a real key. Tests that
  // need a key set their own fake one and stub fetch.
  GROQ_API_KEY: "",
  // Same for Novac (TEST-2): novac.ts refuses to call without a key.
  NOVAC_SECRET_KEY: "",
  NOVAC_WEBHOOK_SECRET: "",
  JWT_SECRET: process.env.JWT_SECRET ?? "test-only-jwt-secret-never-use-in-prod-0123456789",
  ISSUER_PRIVATE_KEY:
    process.env.ISSUER_PRIVATE_KEY ??
    "0101010101010101010101010101010101010101010101010101010101010101",
};

export default defineConfig({
  test: {
    // Once for the whole run, before either project: it rebuilds the one test database.
    globalSetup: ["./test/setup.ts"],
    projects: [
      {
        test: {
          ...shared,
          name: "api",
          include: ["**/*.test.ts"],
          exclude: ["**/node_modules/**", "**/dist/**", "**/.vercel/**", COMMITTED],
          env: { ...env, KOBO_TEST_COMMITS: "" },
          sequence: { groupOrder: 0 },
        },
      },
      {
        // After every other test and one file at a time: ledgerCheck totals the whole database,
        // so rows saved here would show up in another file's check.
        test: {
          ...shared,
          name: "api-committed",
          include: [COMMITTED],
          exclude: ["**/node_modules/**", "**/dist/**", "**/.vercel/**"],
          env: { ...env, KOBO_TEST_COMMITS: "1" },
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
