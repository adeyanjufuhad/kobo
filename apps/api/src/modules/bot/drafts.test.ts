// TASK-02 §9 drafts.test.ts: cash-out only through Confirm, a double tap pays once, and nobody
// else's chat can confirm (AI-1).
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createUser, fundWallet, uniquePhone } from "../../../test/fixtures";
import {
  callbackUpdate,
  fakeBot,
  newChatId,
  textUpdate,
} from "../../../test/fixtures/telegram/fake";
import type { Tx } from "../../db/client";
import { setBankDetails, setTelegramChat } from "../auth";
import { requestPayout } from "./data";
import { createPayoutDraft, draftData } from "./drafts";
import { text } from "./format";
import { resetLinkThrottle } from "./linking";
import { payoutDrafts } from "./schema";

// The payouts module (David's TASK-05) as an idempotent fake: one payout per key.
const payoutsByKey = new Map<string, string>();
vi.mock("./data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./data")>()),
  requestPayout: vi.fn(async (_userId: string, amountKobo: number, key: string) => {
    if (!payoutsByKey.has(key)) payoutsByKey.set(key, `payout-${payoutsByKey.size + 1}`);
    return {
      ok: true as const,
      payout: {
        id: "0193c8a0-0000-7000-8000-00000000000" + payoutsByKey.size,
        status: "pending" as const,
        amountKobo,
        bankName: "GTBank",
        accountNumberLast4: "1234",
      },
    };
  }),
}));

beforeEach(() => {
  resetLinkThrottle();
  payoutsByKey.clear();
  vi.mocked(requestPayout).mockClear();
});
afterAll(async () => closeTestDb());

async function linkedVendor(tx: Tx, walletKobo = 1_412_900) {
  const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
  await fundWallet(tx, vendor.id, walletKobo);
  await setBankDetails(vendor.id, {
    bankCode: "058",
    bankName: "GTBank",
    accountNumber: "0123451234",
    accountName: "MAMA TOLU",
  });
  const chat = newChatId();
  await setTelegramChat(vendor.id, chat);
  return { vendor, chat };
}

/** Sends /cashout and returns the draft id from the Confirm button. */
async function cashout(t: ReturnType<typeof fakeBot>, chat: number): Promise<string> {
  await t.bot.handleUpdate(textUpdate(chat, "/cashout"));
  const confirm = t.lastButtons().find((d) => d.startsWith("pd:c:"));
  expect(confirm).toBeDefined();
  return confirm!.slice("pd:c:".length);
}

describe("cash-out drafts", () => {
  it("/cashout offers the whole wallet with Confirm, Cancel and Choose amount", async () => {
    await withTestTx(async (tx) => {
      const { chat } = await linkedVendor(tx);
      const t = fakeBot();
      const id = await cashout(t, chat);
      expect(t.lastReply()).toBe("Cash out ₦14,129 to GTBank ••1234?");
      expect(t.lastButtons()).toEqual([draftData.confirm(id), draftData.cancel(id), "pd:a"]);
      expect(requestPayout).not.toHaveBeenCalled();
    });
  });

  it("Confirm twice asks with the same key and makes one payout", async () => {
    await withTestTx(async (tx) => {
      const { vendor, chat } = await linkedVendor(tx);
      const t = fakeBot();
      const id = await cashout(t, chat);
      await t.bot.handleUpdate(callbackUpdate(chat, draftData.confirm(id)));
      await t.bot.handleUpdate(callbackUpdate(chat, draftData.confirm(id)));

      expect(requestPayout).toHaveBeenCalledTimes(2);
      expect(vi.mocked(requestPayout).mock.calls).toEqual([
        [vendor.id, 1_412_900, id],
        [vendor.id, 1_412_900, id],
      ]);
      expect(payoutsByKey.size).toBe(1);
      expect(t.edits()[0]).toBe("Cash-out of ₦14,129 to GTBank ••1234 is on its way.");
      const [draft] = await tx.select().from(payoutDrafts).where(eq(payoutDrafts.id, id));
      expect(draft!.status).toBe("confirmed");
    });
  });

  it("another user's chat can't confirm or cancel the draft", async () => {
    await withTestTx(async (tx) => {
      const { chat } = await linkedVendor(tx);
      const other = await linkedVendor(tx);
      const t = fakeBot();
      const id = await cashout(t, chat);
      await t.bot.handleUpdate(callbackUpdate(other.chat, draftData.confirm(id)));
      await t.bot.handleUpdate(callbackUpdate(other.chat, draftData.cancel(id)));
      expect(t.answers()).toEqual([text.notYours, text.notYours]);
      expect(requestPayout).not.toHaveBeenCalled();
      const [draft] = await tx.select().from(payoutDrafts).where(eq(payoutDrafts.id, id));
      expect(draft!.status).toBe("open");
    });
  });

  it("an unlinked chat's tap does nothing", async () => {
    await withTestTx(async (tx) => {
      const { chat } = await linkedVendor(tx);
      const t = fakeBot();
      const id = await cashout(t, chat);
      await t.bot.handleUpdate(callbackUpdate(newChatId(), draftData.confirm(id)));
      expect(requestPayout).not.toHaveBeenCalled();
      expect(t.lastReply()).toBe(text.instructions);
    });
  });

  it("a draft older than 15 minutes expires instead of paying", async () => {
    await withTestTx(async (tx) => {
      const { chat } = await linkedVendor(tx);
      const t = fakeBot();
      const id = await cashout(t, chat);
      await tx
        .update(payoutDrafts)
        .set({ createdAt: new Date(Date.now() - 16 * 60 * 1000) })
        .where(eq(payoutDrafts.id, id));
      await t.bot.handleUpdate(callbackUpdate(chat, draftData.confirm(id)));
      expect(t.edits()).toEqual([text.draftExpired]);
      expect(requestPayout).not.toHaveBeenCalled();
    });
  });

  it("Cancel closes the draft, and Confirm after it does nothing", async () => {
    await withTestTx(async (tx) => {
      const { chat } = await linkedVendor(tx);
      const t = fakeBot();
      const id = await cashout(t, chat);
      await t.bot.handleUpdate(callbackUpdate(chat, draftData.cancel(id)));
      await t.bot.handleUpdate(callbackUpdate(chat, draftData.confirm(id)));
      expect(t.edits()).toEqual([text.draftCancelled, text.draftCancelled]);
      expect(requestPayout).not.toHaveBeenCalled();
    });
  });

  it("Choose amount asks for a number and makes a new draft for it", async () => {
    await withTestTx(async (tx) => {
      const { chat } = await linkedVendor(tx);
      const t = fakeBot();
      await t.bot.handleUpdate(callbackUpdate(chat, draftData.chooseAmount));
      expect(t.lastReply()).toBe(text.amountPrompt);
      await t.bot.handleUpdate(
        textUpdate(chat, "5,000", { replyTo: { text: text.amountPrompt, fromBot: true } }),
      );
      expect(t.lastReply()).toBe("Cash out ₦5,000 to GTBank ••1234?");
      await t.bot.handleUpdate(
        textUpdate(chat, "50000", { replyTo: { text: text.amountPrompt, fromBot: true } }),
      );
      expect(t.lastReply()).toBe(text.cashoutTooMuch(1_412_900));
    });
  });

  it("createPayoutDraft refuses what the payout would refuse", async () => {
    await withTestTx(async (tx) => {
      const { vendor } = await linkedVendor(tx, 100_000);
      await expect(createPayoutDraft(vendor.id, 40_000)).rejects.toMatchObject({
        code: "payout_too_small",
      });
      await expect(createPayoutDraft(vendor.id, 200_000)).rejects.toMatchObject({
        code: "insufficient_funds",
      });
      const student = await createUser(tx, { phone: uniquePhone() });
      await expect(createPayoutDraft(student.id, 60_000)).rejects.toMatchObject({
        code: "forbidden",
      });
      const noBank = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, noBank.id, 100_000);
      await expect(createPayoutDraft(noBank.id, 60_000)).rejects.toMatchObject({
        code: "bank_not_set",
      });
      const draft = await createPayoutDraft(vendor.id, 60_000);
      expect(draft.summary).toBe("Cash out ₦600 to GTBank ••1234?");
    });
  });
});
