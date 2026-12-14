// Milestone B (TASK-04): end-to-end offline flow against the local test database.
import { vendorFeeKobo } from "@kobo/shared/money";
import { afterAll, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  createUser,
  expectMoneyInvariants,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import { getAccountBalance, getBalances, ledgerCheck, systemAccount } from "../ledger";
import { settleTokens } from "./index";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));

afterAll(async () => closeTestDb());

describe("Milestone B: offline flow e2e", () => {
  it("funds a student, loads offline money, pays a vendor offline twice, settles, and passes ledgerCheck", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const { payer, device, allowanceId, state } = await issueTestAllowance(tx, {
        fundKobo: 500_000,
        amountKobo: 200_000,
      });

      const feesAccount = await systemAccount("kobo_fees", tx);
      const feesBefore = await getAccountBalance(feesAccount, tx);
      const vendorBefore = (await getBalances(vendor.id, tx)).walletKobo;

      const amount1 = 80_000;
      const amount2 = 45_000;
      const payment1 = payOffline(state, device.privateKey, vendor, amount1);
      const payment2 = payOffline(payment1.state, device.privateKey, vendor, amount2);

      const results = await settleTokens([payment1.token, payment2.token], {
        userId: vendor.id,
        pendingCount: 0,
      });

      expect(results).toEqual([
        {
          token: payment1.token,
          status: "settled",
          allowanceId,
          seq: 1,
          amountKobo: amount1,
        },
        {
          token: payment2.token,
          status: "settled",
          allowanceId,
          seq: 2,
          amountKobo: amount2,
        },
      ]);

      const fee1 = vendorFeeKobo(amount1);
      const fee2 = vendorFeeKobo(amount2);
      const totalFees = fee1 + fee2;
      const expectedVendorNet = amount1 - fee1 + (amount2 - fee2);

      expect((await getBalances(vendor.id, tx)).walletKobo - vendorBefore).toBe(expectedVendorNet);
      expect((await getAccountBalance(feesAccount, tx)) - feesBefore).toBe(totalFees);
      expect(await getBalances(payer.id, tx)).toEqual({
        walletKobo: 300_000,
        offlineReservedKobo: 200_000 - amount1 - amount2,
      });

      const check = await ledgerCheck(tx);
      expect(check.ok).toBe(true);
      await expectMoneyInvariants(tx);
    });
  });
});
