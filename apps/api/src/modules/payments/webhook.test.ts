// TASK-03 §5 webhook.test.ts (PAYMENTS.md §3.3, §9.5): only a checked webhook is stored, each
// event credits once, and only what Novac itself confirms (MONEY-4). No network (TEST-2).
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { authHeader, createUser, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import type { Tx } from "../../db/client";
import { getBalances, ledgerCheck } from "../ledger";
import funded from "./fixtures/webhook-funded.json";
import payoutOk from "./fixtures/webhook-payout-successful.json";
import { novacEvents } from "./schema";
import { getOrCreateVirtualAccount, onPayoutResult } from "./service";

vi.mock("./novac", async (orig) => ({
  ...(await orig<typeof import("./novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));

const app = buildApp();
const NOVAC_IP = { "x-real-ip": "18.233.137.110" };

beforeEach(() => {
  novacFake.reset();
  onPayoutResult(null);
});
afterAll(async () => closeTestDb());

const post = (body: unknown, headers: Record<string, string> = NOVAC_IP) =>
  app.request("/v1/webhooks/novac", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/** A student with a Novac account, and a funded webhook body for it. */
async function fundedFor(tx: Tx, reference = `NVC-${Math.random().toString(36).slice(2, 10)}`) {
  const user = await createUser(tx, { phone: uniquePhone() });
  const account = await getOrCreateVirtualAccount(user);
  const body = {
    ...funded,
    data: {
      ...funded.data,
      transactionReference: reference,
      transferDetail: { ...funded.data.transferDetail, accountNumber: account.accountNumber },
    },
  };
  return { user, account, body, reference };
}

const events = (tx: Tx) => tx.select().from(novacEvents);

describe("POST /v1/webhooks/novac", () => {
  it("a caller that fails the check gets 401 and nothing is stored (§9.5)", async () => {
    await withTestTx(async (tx) => {
      const { body, user, reference } = await fundedFor(tx);
      novacFake.setTransaction(reference, { amountKobo: 300_000 });
      const res = await post(body, { "x-real-ip": "203.0.113.9" });
      expect(res.status).toBe(401);
      expect(await events(tx)).toHaveLength(0);
      expect((await getBalances(user.id)).walletKobo).toBe(0);
    });
  });

  it("a funded event credits the wallet with Novac's confirmed amount", async () => {
    await withTestTx(async (tx) => {
      const { body, user, reference, account } = await fundedFor(tx);
      // The body claims ₦3,000; Novac's own record says ₦2,500, and that is what counts.
      novacFake.setTransaction(reference, {
        amountKobo: 250_000,
        accountNumber: account.accountNumber,
      });
      const res = await post(body);
      expect(res.status).toBe(200);
      expect((await getBalances(user.id)).walletKobo).toBe(250_000);
      const [row] = await events(tx);
      expect(row).toMatchObject({ type: "virtual_account_funded", error: null });
      expect(row!.processedAt).not.toBeNull();
      expect(JSON.stringify(row!.payload)).not.toContain('"card"');
      expect((await ledgerCheck()).ok).toBe(true);
    });
  });

  it("the same event three times credits once (§9.5)", async () => {
    await withTestTx(async (tx) => {
      const { body, user, reference } = await fundedFor(tx);
      novacFake.setTransaction(reference, { amountKobo: 300_000 });
      for (let i = 0; i < 3; i++) expect((await post(body)).status).toBe(200);
      expect((await getBalances(user.id)).walletKobo).toBe(300_000);
      expect(await events(tx)).toHaveLength(1);
      expect(novacFake.fetchTransaction).toHaveBeenCalledTimes(1);
    });
  });

  it("nothing is credited unless Novac confirms it", async () => {
    await withTestTx(async (tx) => {
      const { body, user } = await fundedFor(tx, "NVC-FORGED-1");
      // fetchTransaction answers null: Novac has no such transaction.
      expect((await post(body)).status).toBe(200);
      expect((await getBalances(user.id)).walletKobo).toBe(0);
      const [row] = await events(tx);
      expect(row!.error).toBe("Novac has no such transaction");

      const other = await fundedFor(tx, "NVC-PENDING-1");
      novacFake.setTransaction("NVC-PENDING-1", { status: "pending" });
      await post(other.body);
      expect((await getBalances(other.user.id)).walletKobo).toBe(0);
    });
  });

  it("an unknown account number is stored with an error and answered 200", async () => {
    await withTestTx(async (tx) => {
      const body = {
        ...funded,
        data: {
          ...funded.data,
          transactionReference: "NVC-UNKNOWN-1",
          transferDetail: { ...funded.data.transferDetail, accountNumber: "0999999999" },
        },
      };
      expect((await post(body)).status).toBe(200);
      const [row] = await events(tx);
      expect(row!.error).toBe("unknown account number");
    });
  });

  it("an event we don't act on is stored and ignored", async () => {
    await withTestTx(async (tx) => {
      const res = await post({ notify: "transaction", notifyType: "abandoned", data: {} });
      expect(res.status).toBe(200);
      const [row] = await events(tx);
      expect(row).toMatchObject({ type: "other", error: null });
    });
  });

  it("a processing error answers 200 with the error kept; replay then credits it", async () => {
    await withTestTx(async (tx) => {
      const { body, user, reference } = await fundedFor(tx);
      novacFake.setTransaction(reference, { amountKobo: 120_000 });
      novacFake.fail("fetchTransaction", "unavailable");
      expect((await post(body)).status).toBe(200);
      const [row] = await events(tx);
      expect(row!.error).toContain("unavailable");
      expect((await getBalances(user.id)).walletKobo).toBe(0);

      novacFake.succeed("fetchTransaction");
      const admin = await createUser(tx, { role: "admin", phone: uniquePhone() });
      const replay = (headers: Record<string, string>) =>
        app.request(`/v1/admin/novac-events/${row!.id}/replay`, { method: "POST", headers });

      expect((await replay(await authHeader(user))).status).toBe(403);
      const res = await replay(await authHeader(admin));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ event: { id: row!.id, error: null } });
      expect((await getBalances(user.id)).walletKobo).toBe(120_000);

      // Replaying again never credits twice (the journal is unique per reference).
      await replay(await authHeader(admin));
      expect((await getBalances(user.id)).walletKobo).toBe(120_000);
      const [after] = await tx.select().from(novacEvents).where(eq(novacEvents.id, row!.id));
      expect(after!.error).toBeNull();
    });
  });

  it("payout results wait as 'no handler' until payouts registers, then go to it", async () => {
    await withTestTx(async (tx) => {
      expect((await post(payoutOk)).status).toBe(200);
      const [row] = await events(tx);
      expect(row).toMatchObject({ type: "transfer_succeeded", error: "no handler" });

      const handler = vi.fn(async () => undefined);
      onPayoutResult(handler);
      const admin = await createUser(tx, { role: "admin", phone: uniquePhone() });
      await app.request(`/v1/admin/novac-events/${row!.id}/replay`, {
        method: "POST",
        headers: await authHeader(admin),
      });
      expect(handler).toHaveBeenCalledWith("kobo-po-0000000001", "succeeded");
    });
  });
});
