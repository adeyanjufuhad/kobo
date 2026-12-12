// The installed-app promise (TASK-05 §3): after one visit, Kobo opens with no network, after the
// tab is killed, and every screen loads from the service worker. Needs no API.
import { expect, test } from "@playwright/test";
import { startServer, waitForServiceWorker } from "./helpers";

const PAGES = [
  "/app",
  "/app/login",
  "/app/register",
  "/app/pay/scan",
  "/app/pay/confirm?r=KOBO1test",
  "/app/receive",
  "/app/receive/request?a=80000",
  "/app/history",
  "/app/settings",
  "/",
];

test("opens every screen with the server gone, after one visit and a killed tab", async ({
  browser,
}) => {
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

    const page = await context.newPage();
    for (const path of PAGES) {
      const response = await page.goto(path);
      expect(response?.ok(), `${path} loads offline`).toBe(true);
      expect(response?.fromServiceWorker(), `${path} comes from the service worker`).toBe(true);
      await expect(page.locator("main").first()).toBeVisible();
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
