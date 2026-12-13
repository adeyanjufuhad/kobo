// Habeeb's TASK-05 seed.test.ts: the demo seed builds the DEMO.md world, and running it twice
// gives the same balances with the ledger still balanced.
import { afterAll, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../test/db";
import { expectMoneyInvariants } from "../../test/fixtures";
import { login } from "../modules/auth/service";
import { getBalances } from "../modules/ledger";
import { getVendorSummary, lagosToday } from "../modules/settlement";
import { DEMO_USERS, seedDemo } from "./seed-demo";

vi.mock("../modules/fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));
afterAll(async () => closeTestDb());

const PIN = "4821";

describe("demo seed", () => {
  it("builds the demo world, and a second run changes nothing", async () => {
    await withTestTx(async (tx) => {
      const now = new Date();
      const snapshot = async () => ({
        tolu: await getBalances(DEMO_USERS.tolu.id, tx),
        kemi: await getBalances(DEMO_USERS.kemi.id, tx),
        mamaTolu: await getBalances(DEMO_USERS.mamaTolu.id, tx),
        summary: await getVendorSummary(DEMO_USERS.mamaTolu.id, lagosToday(now)),
      });

      const logins = await seedDemo(PIN, now);
      expect(logins.map((l) => l.role)).toEqual([
        "student",
        "vendor",
        "vendor",
        "student",
        "admin",
      ]);
      const first = await snapshot();
      expect(first.tolu.walletKobo).toBe(500_000);
      expect(first.kemi.walletKobo).toBe(200_000);
      expect(first.summary).toMatchObject({ count: 9, salesKobo: 1_420_000, feesKobo: 7_100 });
      expect(first.mamaTolu.walletKobo).toBe(1_412_900);

      await seedDemo(PIN, new Date(now.getTime() + 60_000));
      expect(await snapshot()).toEqual(first);
      await expectMoneyInvariants(tx);

      const session = await login({ phone: DEMO_USERS.tolu.phone, pin: PIN });
      expect(session.user.name).toBe("Tolu Adebayo");
    });
  });

  it("refuses a weak DEMO_PIN", async () => {
    await expect(seedDemo("1234")).rejects.toThrow(/DEMO_PIN/);
  });
});
