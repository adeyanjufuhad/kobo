import { defineConfig } from "@playwright/test";

// Public half of the engine test vector issuer key ("01" × 32; packages/engine/test/vectors.json).
const E2E_ISSUER_PUBLIC_KEY = "8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c";

// Offline e2e (TESTING.md §6). Runs against a production build, because Serwist is off in
// `next dev`. NEXT_PUBLIC_DEMO=1 turns on the window.__koboTestScan hook the specs use instead
// of a camera. Uses the Chrome installed on this machine, so no browser download is needed.
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    channel: "chrome",
    serviceWorkers: "allow",
    viewport: { width: 390, height: 844 },
  },
  webServer: [
    {
      command: "node e2e/start-api.mjs",
      url: "http://localhost:8787/v1/health",
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm run build && pnpm run start",
      url: "http://localhost:3000/app/login",
      timeout: 600_000,
      reuseExistingServer: !process.env.CI,
      env: {
        NEXT_PUBLIC_DEMO: "1",
        NEXT_PUBLIC_MOCK_API: "0",
        NEXT_PUBLIC_ISSUER_PUBLIC_KEY:
          process.env.NEXT_PUBLIC_ISSUER_PUBLIC_KEY || E2E_ISSUER_PUBLIC_KEY,
        API_URL: "http://localhost:8787",
      },
    },
  ],
});
