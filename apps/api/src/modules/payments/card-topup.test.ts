// POST /v1/topups/card and its webhook (PAYMENTS.md §3.4). Money appears only when Novac's
// checked webhook shows a card paid for a checkout we started (MONEY-3, MONEY-4). No network.
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { authHeader, createUser, expectMoneyInvariants, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import type { Tx } from "../../db/client";
import { getBalances } from "../ledger";
import cardPaid from "./fixtures/webhook-card.json";
import { cardTopups, novacEvents } from "./schema";

vi.mock("./novac", async (orig) => ({
  ...(await orig<typeof import("./novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));

const app = buildApp();
beforeEach(() => {
  novacFake.reset();
  vi.stubEnv("WEB_URL", "https://kobo.test/");
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => closeTestDb());

const start = (headers: Record<string, string>, body: unknown) =>
  app.request("/v1/topups/card", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const hook = (reference: string, change: Record<string, unknown> = {}, ip = "18.233.137.110") =>
  app.request("/v1/webhooks/novac", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": ip },
    body: JSON.stringify({
      ...cardPaid,
      data: { ...cardPaid.data, transactionReference: reference, ...change },
    }),
  });

async function started(tx: Tx, amountKobo = 100_000) {
  const user = await createUser(tx, { phone: uniquePhone(), name: "Tolu Adebayo" });
  const res = await start(await authHeader(user), { amountKobo });
  expect(res.status).toBe(200);
  const { reference, checkoutUrl } = (await res.json()) as {
    reference: string;
    checkoutUrl: string;
  };
  return { user, reference, checkoutUrl };
}
const walletOf = async (id: string) => (await getBalances(id)).walletKobo;

describe("card top-up", () => {
  it("starting one saves who and how much, and credits nothing", async () => {
    await withTestTx(async (tx) => {
      const { user, reference, checkoutUrl } = await started(tx);
      expect(checkoutUrl).toContain("novacpayment.com");
      expect(reference.length).toBeLessThanOrEqual(50);
      const [row] = await tx.select().from(cardTopups).where(eq(cardTopups.reference, reference));
      expect(row).toMatchObject({ userId: user.id, amountKobo: 100_000 });
      expect(novacFake.createCardCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ redirectUrl: "https://kobo.test/app/topup" }),
      );
      expect(await walletOf(user.id)).toBe(0);
      // Looking a checkout up marks it paid in Novac's test mode, so starting never does that.
      expect(novacFake.fetchTransaction).not.toHaveBeenCalled();
    });
  });

  it("Novac's webhook credits the wallet once, however often it arrives", async () => {
    await withTestTx(async (tx) => {
      const { user, reference } = await started(tx);
      novacFake.setTransaction(reference, { amountKobo: 100_000 });
      for (let i = 0; i < 3; i++) expect((await hook(reference)).status).toBe(200);
      expect(await walletOf(user.id)).toBe(100_000);
      const [event] = await tx.select().from(novacEvents);
      expect(event).toMatchObject({ type: "card_paid", error: null });
      const kept = JSON.stringify(event!.payload);
      expect(kept).not.toContain("4444");
      expect(kept).not.toContain("555555");
      await expectMoneyInvariants(tx);
    });
  });

  it("'successful' with no sign of a card credits nothing, and a real payment after it still does", async () => {
    await withTestTx(async (tx) => {
      const { user, reference } = await started(tx);
      novacFake.setTransaction(reference, { amountKobo: 100_000 });
      const blank = { ...cardPaid.data.card, last4Digits: "", first6Digits: "" };
      await hook(reference, { channel: "", card: blank });
      expect(await walletOf(user.id)).toBe(0);
      expect(novacFake.fetchTransaction).not.toHaveBeenCalled();
      await hook(reference);
      expect(await walletOf(user.id)).toBe(100_000);
    });
  });

  it("a forged caller, an unknown payment or a different amount credits nothing", async () => {
    await withTestTx(async (tx) => {
      const { user, reference } = await started(tx);
      novacFake.setTransaction(reference, { amountKobo: 100_000 });
      expect((await hook(reference, {}, "203.0.113.9")).status).toBe(401);
      await hook("kobo-ct-00000000-0000-7000-8000-00000000dead");
      expect(await walletOf(user.id)).toBe(0);

      novacFake.setTransaction(reference, { amountKobo: 10_000 });
      await hook(reference);
      expect(await walletOf(user.id)).toBe(0);
      const errors = (await tx.select().from(novacEvents)).map((e) => e.error);
      expect(errors).toContain("unknown card payment");
      expect(errors).toContain("the amount paid isn't the amount asked for");
    });
  });

  it("a payment held up by Novac being down can be replayed by an admin", async () => {
    await withTestTx(async (tx) => {
      const { user, reference } = await started(tx);
      novacFake.setTransaction(reference, { amountKobo: 100_000 });
      novacFake.fail("fetchTransaction", "unavailable");
      // Only the card details say a card was used; they aren't kept, but that fact is.
      await hook(reference, { channel: "" });
      expect(await walletOf(user.id)).toBe(0);
      novacFake.succeed("fetchTransaction");
      const [event] = await tx.select().from(novacEvents);
      const admin = await createUser(tx, { role: "admin", phone: uniquePhone() });
      await app.request(`/v1/admin/novac-events/${event!.id}/replay`, {
        method: "POST",
        headers: await authHeader(admin),
      });
      expect(await walletOf(user.id)).toBe(100_000);
    });
  });

  it("refuses amounts outside ₦100 to ₦50,000, and people who aren't signed in", async () => {
    await withTestTx(async (tx) => {
      const headers = await authHeader(await createUser(tx, { phone: uniquePhone() }));
      for (const amountKobo of [9_999, 5_000_001, 100.5, "100000", null]) {
        expect((await start(headers, { amountKobo })).status).toBe(400);
      }
      expect((await start({}, { amountKobo: 100_000 })).status).toBe(401);
      expect(novacFake.createCardCheckout).not.toHaveBeenCalled();
    });
  });

  it("Novac down → 503 novac_unavailable", async () => {
    await withTestTx(async (tx) => {
      const headers = await authHeader(await createUser(tx, { phone: uniquePhone() }));
      novacFake.fail("createCardCheckout", "unavailable");
      const res = await start(headers, { amountKobo: 100_000 });
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ error: { code: "novac_unavailable" } });
    });
  });
});
