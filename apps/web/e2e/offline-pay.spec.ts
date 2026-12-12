// TESTING.md §6: a student pays a vendor with both phones offline, then both settle online.
// Needs the API on localhost:8787 with the test database and the two users below seeded with
// these PINs, the student holding at least ₦2,000. Until the API has auth and payments, this
// test skips itself with the reason.
import { expect, request, test } from "@playwright/test";
import { cutApi, logIn, qrText, restoreApi, scan } from "./helpers";

const API = "http://localhost:8787/v1";
// Must match the e2e users in the API's test seed (raised with David in TASK-05's PR).
const STUDENT = { phone: "8030000001", pin: "1357" };
const VENDOR = { phone: "8030000002", pin: "2468" };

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

  // 1. Both sign in.
  await logIn(a, STUDENT.phone, STUDENT.pin);
  await logIn(b, VENDOR.phone, VENDOR.pin);

  // 2. A loads ₦2,000 offline money.
  await a.goto("/app/load");
  await a.getByRole("button", { name: "₦2,000", exact: true }).click();
  await a.getByRole("button", { name: "Load ₦2,000" }).click();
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
  await a.keyboard.type(STUDENT.pin);
  await a.waitForURL(/\/app\/pay\/show/);
  const token = await qrText(a);
  await b.getByRole("button", { name: "Scan their code" }).click();
  await b.waitForURL(/\/app\/receive\/scan/);
  await scan(b, token);
  await expect(b.getByRole("status", { name: "Paid ₦800" })).toBeVisible();

  // 6. Back online: within 10 seconds both see it settled.
  await restoreApi(student);
  await restoreApi(vendor);
  for (const page of [a, b]) {
    await page.goto("/app/history");
    await expect(page.getByText("Settled").first()).toBeVisible({ timeout: 10_000 });
  }

  await student.close();
  await vendor.close();
});
