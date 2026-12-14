// The bot's Confirm button now pays out through requestPayout (TASK-05 Done: "Habeeb's confirm
// button pays out once when tapped twice"). Real draft + payouts code, Novac faked (TEST-2).
import { uuidv7 } from "uuidv7";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { createUser, fundWallet, uniquePhone } from "../../../test/fixtures";
import { setBankDetails } from "../auth";
import { confirmDraft, createPayoutDraft } from "../bot/drafts";
import { getBalances, ledgerCheck } from "../ledger";
import { clearBankCache, getPayout } from "./index";

vi.mock("../payments/novac", async (orig) => ({
  ...(await orig<typeof import("../payments/novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));
vi.mock("../bot", async (orig) => ({
  ...(await orig<typeof import("../bot")>()),
  sendTelegram: vi.fn(async () => "not_linked" as const),
}));

beforeEach(() => {
  novacFake.reset();
  clearBankCache();
});
afterAll(async () => closeTestDb());

describe("bot Confirm → payouts", () => {
  it("two taps on one draft make one payout and take the money once", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 200_000);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123451234",
        accountName: "MAMA TOLU FOODS",
      });
      const { draftId } = await createPayoutDraft(vendor.id, 150_000);

      const first = await confirmDraft(draftId, vendor.id);
      const second = await confirmDraft(draftId, vendor.id);

      for (const r of [first, second]) {
        expect(r).toMatchObject({ kind: "payout", result: { ok: true } });
      }
      expect(novacFake.initiateTransfer).toHaveBeenCalledTimes(1);
      expect(await getPayout(vendor.id)).toHaveLength(1);
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(50_000);
      expect((await ledgerCheck(tx)).ok).toBe(true);
    });
  });

  it("a refusal comes back as the payout's own error, with the money untouched", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 100_000);
      // No bank saved.
      const { requestPayout } = await import("../bot/data");
      const r = await requestPayout(vendor.id, 60_000, uuidv7());
      expect(r).toEqual({ ok: false, code: "bank_not_set", message: expect.any(String) });
      expect((await getBalances(vendor.id, tx)).walletKobo).toBe(100_000);
    });
  });
});
