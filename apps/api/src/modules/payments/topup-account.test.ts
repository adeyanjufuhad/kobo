// TASK-03 §5 topup-account.test.ts: POST /v1/topups/account makes one Novac account per person,
// even under parallel calls, and says so plainly when Novac is down. No network (TEST-2).
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { authHeader, createUser, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import { virtualAccounts } from "./schema";

vi.mock("./novac", async (orig) => ({
  ...(await orig<typeof import("./novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));

const app = buildApp();
beforeEach(() => novacFake.reset());
afterAll(async () => closeTestDb());

const ask = async (headers: Record<string, string>) =>
  app.request("/v1/topups/account", { method: "POST", headers });

describe("POST /v1/topups/account", () => {
  it("creates the account the first time and returns the same one after", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone(), name: "Tolu Adebayo" });
      const headers = await authHeader(user);
      const first = await ask(headers);
      expect(first.status).toBe(200);
      const body = await first.json();
      expect(body).toEqual({
        bankName: "Test NOVAC VA",
        accountNumber: expect.stringMatching(/^\d{10}$/),
        accountName: "Tolu Adebayo",
      });
      const second = await ask(headers);
      expect(await second.json()).toEqual(body);
      expect(novacFake.createVirtualAccount).toHaveBeenCalledTimes(1);
    });
  });

  it("parallel calls store one account", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      const headers = await authHeader(user);
      const answers = await Promise.all([ask(headers), ask(headers), ask(headers)]);
      const bodies = (await Promise.all(answers.map((r) => r.json()))) as {
        accountNumber: string;
      }[];
      expect(answers.every((r) => r.status === 200)).toBe(true);
      expect(new Set(bodies.map((b) => b.accountNumber)).size).toBe(1);
      expect(await tx.select().from(virtualAccounts)).toHaveLength(1);
    });
  });

  it("Novac down → 503 novac_unavailable, nothing stored", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      novacFake.fail("createVirtualAccount", "unavailable");
      const res = await ask(await authHeader(user));
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ error: { code: "novac_unavailable" } });
      expect(await tx.select().from(virtualAccounts)).toHaveLength(0);
    });
  });

  it("an account Novac already holds is fetched, not made twice", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      // A first try reached Novac but its answer was lost.
      await novacFake.createVirtualAccount(user);
      novacFake.fail("createVirtualAccount", "rejected");
      const res = await ask(await authHeader(user));
      expect(res.status).toBe(200);
      expect(novacFake.getVirtualAccount).toHaveBeenCalledWith(`kobo-va-${user.id}`);
    });
  });

  it("needs a login, and a frozen account can't top up", async () => {
    await withTestTx(async (tx) => {
      expect((await app.request("/v1/topups/account", { method: "POST" })).status).toBe(401);
      const frozen = await createUser(tx, { phone: uniquePhone(), frozen: true });
      const res = await ask(await authHeader(frozen));
      expect(res.status).toBe(403);
      expect(novacFake.createVirtualAccount).not.toHaveBeenCalled();
    });
  });
});
