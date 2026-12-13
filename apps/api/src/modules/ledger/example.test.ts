import { afterAll, afterEach, describe, expect, it } from "vitest";
import { closeTestDb, withCommittedTestDb, withTestTx } from "../../../test/db";
import { createUser, uniquePhone } from "../../../test/fixtures";
import {
  getAccountBalance,
  getBalances,
  ledgerCheck,
  postJournal,
  systemAccount,
  userAccount,
} from "./service";

afterEach(async () => {
  const report = await withCommittedTestDb((db) => ledgerCheck(db));
  expect(report.ok).toBe(true);
});

afterAll(async () => {
  await closeTestDb();
});

describe("ledger/example (PAYMENTS.md §2.3 & §9 #4)", () => {
  it("replays the worked example row by row and matches every column", async () => {
    await withTestTx(async (tx) => {
      const tolu = await createUser(tx, {
        name: "Tolu Adebayo",
        role: "student",
        phone: uniquePhone(),
      });
      const mama = await createUser(tx, {
        name: "Mama Tolu",
        role: "vendor",
        businessName: "Mama Tolu",
        phone: uniquePhone(),
      });

      const toluWallet = await userAccount(tolu.id, "wallet", tx);
      const toluReserved = await userAccount(tolu.id, "offline_reserved", tx);
      const mamaWallet = await userAccount(mama.id, "wallet", tx);
      const fees = await systemAccount("kobo_fees", tx);
      const novacClearing = await systemAccount("novac_clearing", tx);
      const payoutClearing = await systemAccount("payout_clearing", tx);

      // Baseline system accounts so parallel test files committing rows never interfere.
      const baseFees = await getAccountBalance(fees, tx);
      const baseNovac = await getAccountBalance(novacClearing, tx);
      const basePayout = await getAccountBalance(payoutClearing, tx);

      const snapshot = async () => {
        const t = await getBalances(tolu.id, tx);
        const m = await getBalances(mama.id, tx);
        const f = (await getAccountBalance(fees, tx)) - baseFees;
        const nc = (await getAccountBalance(novacClearing, tx)) - baseNovac;
        const pc = (await getAccountBalance(payoutClearing, tx)) - basePayout;
        expect(t.walletKobo + t.offlineReservedKobo + m.walletKobo + f + nc + pc).toBe(0);
        return {
          toluWallet: t.walletKobo,
          toluReserved: t.offlineReservedKobo,
          mamaWallet: m.walletKobo,
          fees: f,
          novacClearing: nc,
          payoutClearing: pc,
        };
      };

      // Row 1: Top-up ₦3,000 (300_000 kobo)
      await postJournal(
        "topup",
        "ex_topup_1",
        [
          { accountId: novacClearing, amountKobo: -300_000 },
          { accountId: toluWallet, amountKobo: 300_000 },
        ],
        { tx },
      );
      expect(await snapshot()).toEqual({
        toluWallet: 300_000,
        toluReserved: 0,
        mamaWallet: 0,
        fees: 0,
        novacClearing: -300_000,
        payoutClearing: 0,
      });

      // Row 2: Load ₦2,000 offline (200_000 kobo)
      await postJournal(
        "allowance_issue",
        "ex_allow_1",
        [
          { accountId: toluWallet, amountKobo: -200_000 },
          { accountId: toluReserved, amountKobo: 200_000 },
        ],
        { tx },
      );
      expect(await snapshot()).toEqual({
        toluWallet: 100_000,
        toluReserved: 200_000,
        mamaWallet: 0,
        fees: 0,
        novacClearing: -300_000,
        payoutClearing: 0,
      });

      // Row 3: Pay ₦800 (fee 400 kobo = 0.5%)
      await postJournal(
        "settlement",
        "ex_allow_1:1",
        [
          { accountId: toluReserved, amountKobo: -80_000 },
          { accountId: mamaWallet, amountKobo: 79_600 },
          { accountId: fees, amountKobo: 400 },
        ],
        { tx, meta: { vendorBusinessName: "Mama Tolu", payerName: "Tolu Adebayo" } },
      );
      expect(await snapshot()).toEqual({
        toluWallet: 100_000,
        toluReserved: 120_000,
        mamaWallet: 79_600,
        fees: 400,
        novacClearing: -300_000,
        payoutClearing: 0,
      });

      // Row 4: Pay ₦500 (fee 250 kobo = 0.5%)
      await postJournal(
        "settlement",
        "ex_allow_1:2",
        [
          { accountId: toluReserved, amountKobo: -50_000 },
          { accountId: mamaWallet, amountKobo: 49_750 },
          { accountId: fees, amountKobo: 250 },
        ],
        { tx, meta: { vendorBusinessName: "Mama Tolu", payerName: "Tolu Adebayo" } },
      );
      expect(await snapshot()).toEqual({
        toluWallet: 100_000,
        toluReserved: 70_000,
        mamaWallet: 129_350,
        fees: 650,
        novacClearing: -300_000,
        payoutClearing: 0,
      });

      // Row 5: Close allowance (release ₦700 = 70_000 kobo)
      await postJournal(
        "allowance_release",
        "ex_allow_1",
        [
          { accountId: toluReserved, amountKobo: -70_000 },
          { accountId: toluWallet, amountKobo: 70_000 },
        ],
        { tx },
      );
      expect(await snapshot()).toEqual({
        toluWallet: 170_000,
        toluReserved: 0,
        mamaWallet: 129_350,
        fees: 650,
        novacClearing: -300_000,
        payoutClearing: 0,
      });

      // Row 6: Mama Tolu cashes out ₦1,000 (100_000 kobo)
      await postJournal(
        "payout",
        "ex_payout_1",
        [
          { accountId: mamaWallet, amountKobo: -100_000 },
          { accountId: payoutClearing, amountKobo: 100_000 },
        ],
        { tx },
      );
      expect(await snapshot()).toEqual({
        toluWallet: 170_000,
        toluReserved: 0,
        mamaWallet: 29_350,
        fees: 650,
        novacClearing: -300_000,
        payoutClearing: 100_000,
      });

      // Row 7: Novac confirms payout succeeded
      await postJournal(
        "payout_succeeded",
        "ex_payout_1",
        [
          { accountId: payoutClearing, amountKobo: -100_000 },
          { accountId: novacClearing, amountKobo: 100_000 },
        ],
        { tx },
      );
      expect(await snapshot()).toEqual({
        toluWallet: 170_000,
        toluReserved: 0,
        mamaWallet: 29_350,
        fees: 650,
        novacClearing: -200_000,
        payoutClearing: 0,
      });

      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });
});
