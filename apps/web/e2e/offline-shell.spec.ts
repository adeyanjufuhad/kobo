// The installed-app promise (TASK-05 §3): after one visit, Kobo opens with no network, after the
// tab is killed, and every /app screen (plus the shell fallback) loads from the service worker.
// Needs no API.
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { expect, test } from "@playwright/test";
import { startServer, waitForServiceWorker } from "./helpers";

function discoverAppRoutes(dir = join(import.meta.dirname, "..", "app", "app")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return discoverAppRoutes(full);
    if (entry.name !== "page.tsx") return [];
    const route = relative(join(import.meta.dirname, "..", "app"), dir)
      .split(sep)
      .join("/");
    return [`/${route}`];
  });
}

// Query-string variants tested alongside every static /app route.
const QUERY_OVERRIDES: Record<string, string> = {
  "/app/pay/confirm": "/app/pay/confirm?r=KOBO1test",
  "/app/receive/request": "/app/receive/request?a=80000",
};

const APP_PAGES = discoverAppRoutes()
  .sort()
  .map((route) => QUERY_OVERRIDES[route] ?? route);

test("opens every /app screen and fallback with the server gone, after one visit and a killed tab", async ({
  browser,
}) => {
  expect(APP_PAGES.length).toBeGreaterThanOrEqual(16);
  const server = await startServer(3107);
  const context = await browser.newContext({ baseURL: server.url });
  try {
    const first = await context.newPage();
    await first.goto("/app");
    await waitForServiceWorker(first);
    await first.close(); // the "killed tab"

    server.stop(); // no network: nothing answers on this origin any more
    await expect
      .poll(() =>
        fetch(`${server.url}/app`).then(
          () => "up",
          () => "down",
        ),
      )
      .toBe("down");

    for (const path of [...APP_PAGES, "/app/not-a-real-route", "/"]) {
      const page = await context.newPage();
      const response = await page.goto(path);
      expect(response?.ok(), `${path} loads offline`).toBe(true);
      expect(response?.fromServiceWorker(), `${path} comes from the service worker`).toBe(true);
      await expect(page.locator("main").first()).toBeVisible();
      await page.close();
    }
  } finally {
    server.stop();
    await context.close();
  }
});

test("never keeps /api responses in a cache (WEB-4)", async ({ page }) => {
  await page.goto("/app");
  await waitForServiceWorker(page);
  await page.evaluate(() => fetch("/api/v1/health").catch(() => undefined));
  const cachedApi = await page.evaluate(async () => {
    const found: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        if (new URL(request.url).pathname.startsWith("/api/")) found.push(request.url);
      }
    }
    return found;
  });
  expect(cachedApi).toEqual([]);
});
