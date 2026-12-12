// TASK-04 §6 order.test.ts; PAYMENTS.md §9 item 8: any upload order, the same final balances.
import { afterAll, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  createUser,
  expectMoneyInvariants,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import type { Tx } from "../../db/client";
import { getAccountBalance, getBalances, systemAccount } from "../ledger";
import { settleTokens } from "./service";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));
afterAll(async () => closeTestDb());

const ORDERS = [
  [0, 1, 2, 3, 4, 5],
  [5, 4, 3, 2, 1, 0],
  [2, 5, 0, 3, 1, 4],
  [3, 0, 4, 1, 5, 2],
  [4, 2, 5, 1, 0, 3],
];

/** Two payers, two vendors, six tokens: an honest chain, plus a double spend and an overspend. */
async function world(tx: Tx) {
  const v1 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
  const v2 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
  const honest = await issueTestAllowance(tx, { fundKobo: 300_000, amountKobo: 200_000 });
  const h1 = payOffline(honest.state, honest.device.privateKey, v1, 40_000);
  const h2 = payOffline(h1.state, honest.device.privateKey, v2, 35_000);
  const h3 = payOffline(h2.state, honest.device.privateKey, v1, 25_000);

  const cheat = await issueTestAllowance(tx, { fundKobo: 120_000, amountKobo: 100_000 });
  const c1 = payOffline(cheat.state, cheat.device.privateKey, v1, 70_000);
  const c1b = payOffline(cheat.state, cheat.device.privateKey, v2, 60_000);
  const c2 = payOffline(c1.state, cheat.device.privateKey, v2, 20_000);

  return {
    tokens: [h1.token, h2.token, h3.token, c1.token, c1b.token, c2.token],
    people: [honest.payer.id, cheat.payer.id, v1.id, v2.id],
  };
}

async function snapshot(tx: Tx, people: string[]) {
  const balances = [];
  for (const id of people) balances.push(await getBalances(id, tx));
  return {
    balances,
    fees: await getAccountBalance(await systemAccount("kobo_fees", tx), tx),
    loss: await getAccountBalance(await systemAccount("fraud_loss", tx), tx),
  };
}

describe("settlement order", () => {
  it("the same 6 tokens in 5 orders give identical final balances (§9.8)", async () => {
    const outcomes = [];
    for (const order of ORDERS) {
      outcomes.push(
        await withTestTx(async (tx) => {
          const { tokens, people } = await world(tx);
          const before = await snapshot(tx, []);
          // Upload one at a time, as phones coming online one by one would.
          for (const i of order) await settleTokens([tokens[i]!], { userId: people[2]! });
          const after = await snapshot(tx, people);
          await expectMoneyInvariants(tx);
          return { ...after, fees: after.fees - before.fees, loss: after.loss - before.loss };
        }),
      );
    }
    for (const outcome of outcomes.slice(1)) expect(outcome).toEqual(outcomes[0]);
    // And the numbers are the right ones, not just consistent.
    expect(outcomes[0]!.balances[2]).toEqual({ walletKobo: 135_000 - 675, offlineReservedKobo: 0 });
  });
});
