import { execSync, spawn } from "node:child_process";
import { expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * A `next start` of the current build on its own port, which a test can kill to take the
 * network away for real. Chromium's setOffline blocks navigations before the service worker can
 * answer them, and Playwright's request routing bypasses the service worker, so neither shows
 * what a phone in airplane mode does. A server that's gone does.
 */
export async function startServer(port: number): Promise<{ url: string; stop: () => void }> {
  // One command string (the port is a number we chose), so no shell-escaped argument list.
  const child = spawn(`pnpm exec next start --port ${port}`, { shell: true, stdio: "ignore" });
  const url = `http://localhost:${port}`;
  const stop = () => {
    if (child.pid === undefined || child.exitCode !== null) return;
    if (process.platform === "win32") {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  };
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${url}/app/login`)).ok) return { url, stop };
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  stop();
  throw new Error(`next start on port ${port} didn't come up`);
}

/** Make the API unreachable for one context (the web pages still load). */
export async function cutApi(context: BrowserContext): Promise<void> {
  await context.route("**/api/**", (route) => route.abort("internetdisconnected"));
}

export async function restoreApi(context: BrowserContext): Promise<void> {
  await context.unrouteAll({ behavior: "ignoreErrors" });
}

/**
 * Wait until the service worker is installed and actually answering navigations: "activated"
 * can come a moment before it serves pages, so reload until a navigation comes from it.
 */
export async function waitForServiceWorker(page: Page): Promise<void> {
  await page.waitForFunction(
    async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return (
        registration?.active?.state === "activated" &&
        !registration.installing &&
        Boolean(navigator.serviceWorker.controller)
      );
    },
    null,
    { timeout: 30_000, polling: 250 },
  );
  await expect
    .poll(async () => (await page.reload())?.fromServiceWorker() ?? false, {
      timeout: 30_000,
      intervals: [500, 1000],
    })
    .toBe(true);
}

/** Read the text behind the QR on screen (QrShow puts it in data-qr). */
export async function qrText(page: Page): Promise<string> {
  const figure = page.locator("figure[data-qr]");
  await expect(figure).toBeVisible();
  return (await figure.getAttribute("data-qr")) ?? "";
}

/** Feed a code to the open scan screen instead of the camera (demo and test builds only). */
export async function scan(page: Page, text: string): Promise<void> {
  await page.waitForFunction(() => typeof window.__koboTestScan === "function");
  await page.evaluate((code) => window.__koboTestScan?.(code), text);
}

/** Phone, then the 4-digit PIN on the keypad. Waits for S3 device setup to finish too. */
export async function logIn(page: Page, phone: string, pin: string): Promise<void> {
  await page.goto("/app/login");
  await page.getByPlaceholder("803 123 4567").fill(phone);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("status", { name: /Your PIN/ })).toBeVisible();
  await page.keyboard.type(pin);
  await page.waitForURL(/\/app\/?$/);
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible({ timeout: 15_000 });
}
