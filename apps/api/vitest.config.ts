import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./test/setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      JWT_SECRET: process.env.JWT_SECRET ?? "test-only-jwt-secret-never-use-in-prod-0123456789",
      ISSUER_PRIVATE_KEY:
        process.env.ISSUER_PRIVATE_KEY ??
        "0101010101010101010101010101010101010101010101010101010101010101",
    },
  },
});
