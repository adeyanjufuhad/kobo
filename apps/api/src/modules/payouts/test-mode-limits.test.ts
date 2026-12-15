// Novac refuses test transfers above ₦200, so on its test keys every way to cash out stays inside
// ₦100 to ₦200 (PAYMENTS.md §3.1, §6). Live keys keep ₦500 and up, with no cap.
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { novacFake } from "../../../test/fakes/novac";
import { authHeader, createUser, fundWallet, uniquePhone } from "../../../test/fixtures";
import { fakeBot, newChatId, textUpdate } from "../../../test/fixtures/telegram/fake";
import { buildApp } from "../../app";
import { payoutLimits } from "../../lib/payout-limits";
import { setBankDetails, setTelegramChat } from "../auth";
import { getBalances } from "../ledger";
import { requestPayout } from "./index";

type Tx = Parameters<Parameters<typeof withTestTx>[0]>[0];

vi.mock("../payments/novac", async (orig) => ({
  ...(await orig<typeof import("../payments/novac")>()),
  ...(await import("../../../test/fakes/novac")).novacFakeModule,
}));

const useKey = (key: string) => vi.stubEnv("NOVAC_SECRET_KEY", key);

async function vendorWith(tx: Tx, walletKobo: number) {
  const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
  await fundWallet(tx, vendor.id, walletKobo);
  await setBankDetails(vendor.id, {
    bankCode: "058",
    bankName: "GTBank",
    accountNumber: "0123451234",
    accountName: "MAMA TOLU",
  });
  return vendor;
}

beforeEach(() => novacFake.reset());
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => closeTestDb());

describe("cash-out limits", () => {
  it("only Novac's test keys bring the cap", () => {
    useKey("nc_testsk_abc");
    expect(payoutLimits()).toEqual({ minKobo: 10_000, maxKobo: 20_000 });
    useKey("nc_livesk_test");
    expect(payoutLimits()).toEqual({ minKobo: 50_000, maxKobo: null });
  });

  it("on test keys: ₦200 goes to Novac, ₦201 and ₦99 never move money", async () => {
    useKey("nc_testsk_abc");
    await withTestTx(async (tx) => {
      const vendor = await vendorWith(tx, 1_000_000);
      await expect(requestPayout(vendor.id, 20_100, uuidv7())).rejects.toMatchObject({
        code: "payout_too_large",
        message: "Kobo is in test mode, so each cash-out can be up to ₦200.",
      });
      await expect(requestPayout(vendor.id, 9_900, uuidv7())).rejects.toMatchObject({
        code: "payout_too_small",
        message: "The smallest cash-out is ₦100.",
      });
      expect((await getBalances(vendor.id)).walletKobo).toBe(1_000_000);

      expect((await requestPayout(vendor.id, 20_000, uuidv7())).amountKobo).toBe(20_000);
      expect((await getBalances(vendor.id)).walletKobo).toBe(980_000);

      const list = await buildApp().request("/v1/payouts", { headers: await authHeader(vendor) });
      expect(await list.json()).toMatchObject({ limits: { minKobo: 10_000, maxKobo: 20_000 } });
    });
  });

  it("the bot offers ₦200 of a bigger wallet and says why", async () => {
    useKey("nc_testsk_abc");
    await withTestTx(async (tx) => {
      const vendor = await vendorWith(tx, 1_000_000);
      const chat = newChatId();
      await setTelegramChat(vendor.id, chat);
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chat, "/cashout"));
      expect(t.lastReply()).toBe(
        "Cash out ₦200 to GTBank ••1234?\nKobo is in test mode, so each cash-out can be up to ₦200.",
      );
      await t.bot.handleUpdate(textUpdate(chat, "/cashout 500"));
      expect(t.lastReply()).toBe("Kobo is in test mode, so each cash-out can be up to ₦200.");
    });
  });

  it("a refusal from Novac returns the money and doesn't say to try again", async () => {
    await withTestTx(async (tx) => {
      const vendor = await vendorWith(tx, 100_000);
      novacFake.fail("initiateTransfer", "rejected");
      await expect(requestPayout(vendor.id, 50_000, uuidv7())).rejects.toMatchObject({
        message: "Novac didn't accept this cash-out. Your money is back in your wallet.",
      });
      expect((await getBalances(vendor.id)).walletKobo).toBe(100_000);
    });
  });
});
