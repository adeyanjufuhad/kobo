// TASK-04 §6 double-spend.test.ts; PAYMENTS.md §9 items 7 and 9, §7 fraud cover.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  createUser,
  expectMoneyInvariants,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import { closeAllowance } from "../allowances";
import { getUser } from "../auth";
import { onFraudDetected } from "../fraud";
import { getAccountBalance, getBalances, systemAccount } from "../ledger";
import { settleTokens } from "./service";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));

beforeEach(() => vi.mocked(onFraudDetected).mockClear());
afterAll(async () => closeTestDb());

describe("double spend", () => {
  it("pays both vendors, covers the gap from wallet then fraud_loss, freezes, reports once (§9.7)", async () => {
    await withTestTx(async (tx) => {
      const v1 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const v2 = await createUser(tx, {
        role: "vendor",
        phone: uniquePhone(),
        businessName: "Seun's Printing",
      });
      // ₦1,300 in, ₦1,000 loaded: ₦300 stays in the wallet.
      const a = await issueTestAllowance(tx, { fundKobo: 130_000, amountKobo: 100_000 });
      const loss = await systemAccount("fraud_loss", tx);
      const lossBefore = await getAccountBalance(loss, tx);

      // The cheat: the same starting state signs seq 1 twice, ₦800 each.
      const first = payOffline(a.state, a.device.privateKey, v1, 80_000).token;
      const second = payOffline(a.state, a.device.privateKey, v2, 80_000).token;

      const [r1] = await settleTokens([first], { userId: v1.id });
      const [r2] = await settleTokens([second], { userId: v2.id });
      expect(r1?.status).toBe("settled");
      expect(r2).toEqual({
        token: second,
        status: "double_spend",
        allowanceId: a.allowanceId,
        seq: 1,
      });

      // Both honest vendors paid in full, less the fee (MONEY-7).
      expect((await getBalances(v1.id, tx)).walletKobo).toBe(79_600);
      expect((await getBalances(v2.id, tx)).walletKobo).toBe(79_600);
      // ₦1,600 spent from a ₦1,000 allowance: ₦600 gap, ₦300 from the wallet, ₦300 from fraud_loss.
      expect(await getBalances(a.payer.id, tx)).toEqual({ walletKobo: 0, offlineReservedKobo: 0 });
      expect((await getAccountBalance(loss, tx)) - lossBefore).toBe(-30_000);
      expect((await getUser(a.payer.id, tx))?.frozen).toBe(true);

      expect(onFraudDetected).toHaveBeenCalledTimes(1);
      expect(onFraudDetected).toHaveBeenCalledWith({
        payerId: a.payer.id,
        allowanceId: a.allowanceId,
        seq: 1,
        tokens: [first, second],
        kind: "double_spend",
        coveredFromWalletKobo: 30_000,
        coveredFromLossKobo: 30_000,
      });

      // Re-uploading either token changes nothing and doesn't report again.
      const again = await settleTokens([second, first], { userId: a.payer.id });
      expect(again.map((r) => r.status)).toEqual(["duplicate", "duplicate"]);
      expect(onFraudDetected).toHaveBeenCalledTimes(1);
      expect((await getBalances(v2.id, tx)).walletKobo).toBe(79_600);
      await expectMoneyInvariants(tx);
    });
  });

  it("a double spend inside the allowance covers nothing but still freezes", async () => {
    await withTestTx(async (tx) => {
      const v1 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const v2 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx, { fundKobo: 200_000, amountKobo: 200_000 });
      const first = payOffline(a.state, a.device.privateKey, v1, 50_000).token;
      const second = payOffline(a.state, a.device.privateKey, v2, 50_000).token;
      await settleTokens([first, second], { userId: a.payer.id });
      expect(await getBalances(a.payer.id, tx)).toEqual({
        walletKobo: 0,
        offlineReservedKobo: 100_000,
      });
      expect((await getUser(a.payer.id, tx))?.frozen).toBe(true);
      expect(vi.mocked(onFraudDetected).mock.calls[0]?.[0]).toMatchObject({
        kind: "double_spend",
        coveredFromWalletKobo: 0,
        coveredFromLossKobo: 0,
      });
      await expectMoneyInvariants(tx);
    });
  });

  it("an overspend past the allowance on a new seq is paid and handled the same", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx, { fundKobo: 100_000, amountKobo: 100_000 });
      // Branch A: seq 1 ₦600, seq 2 ₦300. Branch B, from the start: seq 1, 2 small, seq 3 ₦700.
      const a1 = payOffline(a.state, a.device.privateKey, vendor, 60_000);
      const a2 = payOffline(a1.state, a.device.privateKey, vendor, 30_000);
      const b1 = payOffline(a.state, a.device.privateKey, vendor, 10_000);
      const b2 = payOffline(b1.state, a.device.privateKey, vendor, 10_000);
      const b3 = payOffline(b2.state, a.device.privateKey, vendor, 70_000);

      const results = await settleTokens([a1.token, a2.token, b3.token], { userId: vendor.id });
      expect(results.map((r) => r.status)).toEqual(["settled", "settled", "double_spend"]);
      // Vendor paid for all three: 160,000 less fees 300 + 150 + 350.
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(160_000 - 800);
      // ₦1,600 against ₦1,000: the ₦600 gap is all fraud_loss (the wallet is empty).
      expect(await getBalances(a.payer.id, tx)).toEqual({ walletKobo: 0, offlineReservedKobo: 0 });
      expect(vi.mocked(onFraudDetected).mock.calls[0]?.[0]).toMatchObject({
        kind: "overspend",
        seq: 3,
        coveredFromWalletKobo: 0,
        coveredFromLossKobo: 60_000,
      });
      expect((await getUser(a.payer.id, tx))?.frozen).toBe(true);
      await expectMoneyInvariants(tx);
    });
  });

  it("after close, a token with a seq above closing_seq is fraud (§9.9)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx, { fundKobo: 200_000, amountKobo: 200_000 });
      const one = payOffline(a.state, a.device.privateKey, vendor, 60_000);
      const hidden = payOffline(one.state, a.device.privateKey, vendor, 30_000);

      // The phone closes with only seq 1 in its log: ₦1,400 goes back to the wallet.
      const closed = await closeAllowance(a.payer.id, a.allowanceId, [one.token]);
      expect(closed.releasedKobo).toBe(140_000);

      const [late] = await settleTokens([hidden.token], { userId: vendor.id });
      expect(late?.status).toBe("double_spend");
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(90_000 - 450);
      // The whole ₦300 comes back out of the wallet the release refilled.
      expect(await getBalances(a.payer.id, tx)).toEqual({
        walletKobo: 110_000,
        offlineReservedKobo: 0,
      });
      expect(vi.mocked(onFraudDetected).mock.calls[0]?.[0]).toMatchObject({
        kind: "after_close",
        seq: 2,
        coveredFromWalletKobo: 30_000,
        coveredFromLossKobo: 0,
      });
      expect((await getUser(a.payer.id, tx))?.frozen).toBe(true);
      await expectMoneyInvariants(tx);
    });
  });

  it("a frozen payer's honest vendor is still paid, and onFraudDetected failing breaks nothing", async () => {
    await withTestTx(async (tx) => {
      vi.mocked(onFraudDetected).mockRejectedValueOnce(new Error("review service down"));
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const v1 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const v2 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx, { fundKobo: 200_000, amountKobo: 200_000 });
      const first = payOffline(a.state, a.device.privateKey, v1, 50_000);
      const second = payOffline(a.state, a.device.privateKey, v2, 50_000).token;
      const next = payOffline(first.state, a.device.privateKey, v1, 20_000).token;

      const results = await settleTokens([first.token, second, next], { userId: a.payer.id });
      expect(results.map((r) => r.status)).toEqual(["settled", "double_spend", "settled"]);
      expect((await getBalances(v1.id, tx)).walletKobo).toBe(70_000 - 350);
      errSpy.mockRestore();
      await expectMoneyInvariants(tx);
    });
  });
});
