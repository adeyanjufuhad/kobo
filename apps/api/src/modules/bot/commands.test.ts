// TASK-02 §9 commands.test.ts: fixed replies from real data, the frozen reply, and no model call
// for any command (AI-3).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  createUser,
  fundWallet,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import { fakeBot, newChatId, textUpdate } from "../../../test/fixtures/telegram/fake";
import { recordSync, setTelegramChat } from "../auth";
import { settleTokens } from "../settlement";
import { text } from "./format";
import { resetLinkThrottle } from "./linking";

vi.mock("../fraud", () => ({ onFraudDetected: vi.fn(async () => {}) }));
beforeEach(() => resetLinkThrottle());
afterEach(() => vi.restoreAllMocks());
afterAll(async () => closeTestDb());

describe("commands", () => {
  it("/balance for a student shows wallet and offline money with its end time", async () => {
    await withTestTx(async (tx) => {
      const { payer } = await issueTestAllowance(tx, { fundKobo: 500_000, amountKobo: 200_000 });
      const chat = newChatId();
      await setTelegramChat(payer.id, chat);
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chat, "/balance"));
      const lines = t.lastReply().split("\n");
      expect(lines[0]).toBe("Your balance");
      expect(lines[1]).toBe("Wallet ₦3,000");
      expect(lines[2]).toMatch(
        /^Offline money ₦2,000 · until \w{3} \d{1,2} \w{3}, \d{1,2}:\d{2} (am|pm)$/,
      );
    });
  });

  it("/balance for a vendor shows the wallet", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 1_412_900);
      const chat = newChatId();
      await setTelegramChat(vendor.id, chat);
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chat, "/balance"));
      expect(t.lastReply()).toBe("Your balance\nWallet ₦14,129\nOffline money ₦0");
    });
  });

  it("/today for a vendor shows sales, fee, take-home and payments waiting to sync", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx);
      const first = payOffline(a.state, a.device.privateKey, vendor, 80_000);
      const second = payOffline(first.state, a.device.privateKey, vendor, 60_000);
      await settleTokens([first.token, second.token], { userId: vendor.id });
      await recordSync(vendor.id, 3);
      const chat = newChatId();
      await setTelegramChat(vendor.id, chat);

      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chat, "/today"));
      expect(t.lastReply()).toBe(
        [
          "Today so far",
          "2 payments · ₦1,400",
          "Kobo fee ₦7 · You keep ₦1,393",
          "3 payments are waiting to sync.",
        ].join("\n"),
      );
    });
  });

  it("/today for a vendor with nothing yet", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const chat = newChatId();
      await setTelegramChat(vendor.id, chat);
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chat, "/today"));
      expect(t.lastReply()).toBe("No payments yet today.");
    });
  });

  it("/today for a student shows today's payments", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const a = await issueTestAllowance(tx);
      const chat = newChatId();
      await setTelegramChat(a.payer.id, chat);
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chat, "/today"));
      expect(t.lastReply()).toBe("No payments yet today.");

      const first = payOffline(a.state, a.device.privateKey, vendor, 80_000);
      const second = payOffline(first.state, a.device.privateKey, vendor, 60_000);
      await settleTokens([first.token, second.token], { userId: vendor.id });
      await t.bot.handleUpdate(textUpdate(chat, "/today"));
      expect(t.lastReply()).toBe("Today so far\n2 payments · ₦1,400");
    });
  });

  it("a frozen user gets the frozen reply, except for /help and /balance", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { role: "vendor", frozen: true, phone: uniquePhone() });
      const chat = newChatId();
      await setTelegramChat(user.id, chat);
      const t = fakeBot();
      for (const message of ["/today", "/cashout", "how far"]) {
        await t.bot.handleUpdate(textUpdate(chat, message));
        expect(t.lastReply()).toBe(text.frozen);
      }
      await t.bot.handleUpdate(textUpdate(chat, "/balance"));
      expect(t.lastReply()).toMatch(/^Your balance/);
      await t.bot.handleUpdate(textUpdate(chat, "/help"));
      expect(t.lastReply()).toBe(text.help("vendor"));
    });
  });

  it("no command reaches the network beyond the recorded Telegram calls (no model call)", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 100_000);
      const chat = newChatId();
      await setTelegramChat(vendor.id, chat);
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const t = fakeBot();
      for (const message of ["/start", "/help", "/balance", "/today", "/cashout", "hello"]) {
        await t.bot.handleUpdate(textUpdate(chat, message));
      }
      expect(t.replies()).toHaveLength(6);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});
