// TESTING.md §6: a student pays a vendor with both phones offline, then both settle online.
// Runs against the local API on localhost:8787 backed by TEST_DATABASE_URL with the demo users
// seeded (apps/api/src/db/seed-demo.ts).
import { expect, request, test } from "@playwright/test";
import { cutApi, logIn, qrText, restoreApi, scan } from "./helpers";

const API = "http://localhost:8787/v1";
const PIN = process.env.DEMO_PIN?.trim() || "1357";
// Demo users from apps/api/src/db/seed-demo.ts (Tolu student with ₦5,000; Mama Tolu vendor).
const STUDENT = { phone: "8100000001", pin: PIN };
const VENDOR = { phone: "8100000002", pin: PIN };

test.beforeAll(async () => {
  const api = await request.newContext();
  let reason = "";
  try {
    const health = await api.get(`${API}/health`);
    if (!health.ok()) reason = `API at ${API} isn't healthy (${health.status()})`;
    for (const user of [STUDENT, VENDOR]) {
      if (reason) break;
      const login = await api.post(`${API}/auth/login`, {
        data: { phone: `+234${user.phone}`, pin: user.pin },
      });
      if (!login.ok())
        reason = `can't log in the seeded e2e user ${user.phone} (${login.status()})`;
    }
  } catch {
    reason = `no API at ${API}`;
  } finally {
    await api.dispose();
  }
  test.skip(Boolean(reason), `Offline payment e2e needs the real API: ${reason}`);
});

test("pays ₦800 with both phones offline, then settles", async ({ browser }) => {
  const student = await browser.newContext();
  const vendor = await browser.newContext();
  const a = await student.newPage();
  const b = await vendor.newPage();

  // 1. Both sign in (and finish one-time S3 device registration before going offline).
  await logIn(a, STUDENT.phone, STUDENT.pin);
  await logIn(b, VENDOR.phone, VENDOR.pin);

  // 2. A loads ₦2,000 offline money.
  await a.goto("/app/load");
  const chip = a.getByRole("button", { name: "₦2,000", exact: true });
  await expect(chip).toBeEnabled();
  await chip.click();
  await a.getByRole("button", { name: /^(Load ₦2,000|Renew offline money)$/ }).click();
  await a.waitForURL(/\/app\/?$/);

  // 3. Both phones lose the network: nothing reaches the API. (The pages themselves loading
  //    offline is offline-shell.spec.ts's job; routing here bypasses the service worker.)
  await cutApi(student);
  await cutApi(vendor);

  // 4. B asks for ₦800; A "scans" the request.
  await b.goto("/app/receive/request?a=80000");
  const requestCode = await qrText(b);
  await a.goto("/app/pay/scan");
  await scan(a, requestCode);

  // 5. A confirms with the PIN and shows the token; B scans it and sees Paid.
  await a.waitForURL(/\/app\/pay\/confirm/);
  await expect(a.getByRole("status", { name: /Your PIN/ })).toBeVisible();
  await a.keyboard.type(STUDENT.pin);
  await a.waitForURL(/\/app\/pay\/show/);
  const token = await qrText(a);
  await b.getByRole("button", { name: "Scan their code" }).click();
  await b.waitForURL(/\/app\/receive\/scan/);
  await scan(b, token);
  await expect(b.getByRole("status", { name: "Paid ₦800" })).toBeVisible();

  // 6. Back online: within 10 seconds A's history and B's history/summary show it settled.
  //    Vendor nets ₦796 on an ₦800 payment (0.5% fee, PAYMENTS.md §8).
  await restoreApi(student);
  await restoreApi(vendor);
  await a.goto("/app/history");
  await expect(
    a.locator("li", { hasText: "₦800" }).filter({ hasText: "Settled" }).first(),
  ).toBeVisible({ timeout: 10_000 });

  await b.goto("/app/history");
  await expect(
    b
      .locator("li", { hasText: "Tolu Adebayo" })
      .filter({ hasText: "+₦796" })
      .filter({ hasText: "Settled" })
      .first(),
  ).toBeVisible({ timeout: 10_000 });

  await b.goto("/app");
  await expect(
    b.locator("li", { hasText: "+₦800" }).filter({ hasText: "Settled" }).first(),
  ).toBeVisible({ timeout: 10_000 });

  await student.close();
  await vendor.close();
});
