// TASK-04 §6 parallel.committed.test.ts: 10 parallel uploads of overlapping batches. These run on the
// test database without a rolled-back transaction (rows commit), because concurrent transactions can't share a rolled-back one;
// the test database is rebuilt at the start of every run.
import { afterAll, describe, expect, it, vi } from "vitest";
import { closeTestDb, withCommittedTestDb } from "../../../test/db";
import {
  createUser,
  expectMoneyInvariants,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import type { Tx } from "../../db/client";
import { getBalances } from "../ledger";
import { settleTokens } from "./service";
import { vendorFeeKobo } from "@kobo/shared/money";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));
afterAll(async () => closeTestDb());

describe("settlement under load", () => {
  it("10 parallel overlapping uploads: no double credit, invariants hold", async () => {
    await withCommittedTestDb(async (pool) => {
      const db = pool as unknown as Tx;
      const vendor = await createUser(db, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(db, { fundKobo: 300_000, amountKobo: 200_000 });

      const amounts = [20_000, 25_000, 30_000, 15_000, 10_000];
      const tokens: string[] = [];
      let state = a.state;
      for (const amount of amounts) {
        const paid = payOffline(state, a.device.privateKey, vendor, amount);
        tokens.push(paid.token);
        state = paid.state;
      }
      // Plus a second token for seq 1: a double spend inside the allowance.
      const cheat = payOffline(a.state, a.device.privateKey, vendor, 12_000).token;
      const all = [...tokens, cheat];

      const batches = Array.from({ length: 10 }, (_, i) =>
        all.filter((_, j) => (i + j) % 3 !== 0 || j === i % all.length),
      );
      await Promise.all(
        batches.map((batch, i) => settleTokens(batch, { userId: i % 2 ? vendor.id : a.payer.id })),
      );

      const expected = [...amounts, 12_000].reduce((n, p) => n + p - vendorFeeKobo(p), 0);
      expect((await getBalances(vendor.id)).walletKobo).toBe(expected);
      const spent = [...amounts, 12_000].reduce((n, p) => n + p, 0);
      expect(await getBalances(a.payer.id)).toEqual({
        walletKobo: 100_000,
        offlineReservedKobo: 200_000 - spent,
      });
      await expectMoneyInvariants(db);
    });
  });
});
