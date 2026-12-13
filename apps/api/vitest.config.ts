import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./test/setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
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
    },
  },
});
