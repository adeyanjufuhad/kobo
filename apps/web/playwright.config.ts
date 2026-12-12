import { defineConfig } from "@playwright/test";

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
  webServer: {
    command: "pnpm run build && pnpm run start",
    url: "http://localhost:3000/app/login",
    timeout: 600_000,
    reuseExistingServer: !process.env.CI,
    env: { NEXT_PUBLIC_DEMO: "1" },
  },
});
