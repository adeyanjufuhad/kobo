// Shortcut buttons (/menu, m:*) and Telegram's chat-scoped command menu (AI_LAYER.md §4.2, AI-1,
// AI-3).
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createUser, fundWallet, uniquePhone } from "../../../test/fixtures";
import {
  callbackUpdate,
  fakeBot,
  newChatId,
  textUpdate,
} from "../../../test/fixtures/telegram/fake";
import { setBankDetails, setTelegramChat } from "../auth";
import { VENDOR_COMMANDS } from "./commands";
import { requestPayout } from "./data";
import { draftData } from "./drafts";
import { text } from "./format";
import { createLinkCode, resetLinkThrottle } from "./linking";
import { payoutDrafts } from "./schema";

vi.mock("./data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./data")>()),
  requestPayout: vi.fn(async () => {
    throw new Error("requestPayout must not be called from menu shortcuts");
  }),
}));

const STUDENT_BUTTONS = ["m:balance", "m:today", "m:ask", "m:help"];
const VENDOR_BUTTONS = ["m:balance", "m:today", "m:cashout", "m:ask", "m:help"];

beforeEach(() => {
  resetLinkThrottle();
  vi.mocked(requestPayout).mockClear();
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => closeTestDb());

describe("bot menu and shortcut buttons", () => {
  it("shows student and vendor button sets under /menu, /help, /start and link confirmation", async () => {
    await withTestTx(async (tx) => {
      const student = await createUser(tx, { name: "Tolu Adebayo", phone: uniquePhone() });
      const vendor = await createUser(tx, {
        name: "Mama Tolu",
        role: "vendor",
        phone: uniquePhone(),
      });

      const studentChat = newChatId();
      const vendorChat = newChatId();
      const t = fakeBot();

      await t.bot.handleUpdate(
        textUpdate(studentChat, `/link ${(await createLinkCode(student.id)).code}`),
      );
      expect(t.lastReply()).toBe("You're connected, Tolu. Try /balance.");
      expect(t.lastButtons()).toEqual(STUDENT_BUTTONS);

      await t.bot.handleUpdate(textUpdate(studentChat, "/start"));
      expect(t.lastReply()).toBe(text.help("student"));
      expect(t.lastReply()).toContain("/menu");
      expect(t.lastButtons()).toEqual(STUDENT_BUTTONS);

      await t.bot.handleUpdate(textUpdate(studentChat, "/help"));
      expect(t.lastReply()).toBe(text.help("student"));
      expect(t.lastButtons()).toEqual(STUDENT_BUTTONS);

      await t.bot.handleUpdate(textUpdate(studentChat, "/menu"));
      expect(t.lastReply()).toBe("What would you like to do?");
      expect(t.lastButtons()).toEqual(STUDENT_BUTTONS);

      await t.bot.handleUpdate(
        textUpdate(vendorChat, `/start ${(await createLinkCode(vendor.id)).code}`),
      );
      expect(t.lastReply()).toBe("You're connected, Mama. Try /balance.");
      expect(t.lastButtons()).toEqual(VENDOR_BUTTONS);

      await t.bot.handleUpdate(textUpdate(vendorChat, "/start"));
      expect(t.lastReply()).toBe(text.help("vendor"));
      expect(t.lastButtons()).toEqual(VENDOR_BUTTONS);

      await t.bot.handleUpdate(textUpdate(vendorChat, "/help"));
      expect(t.lastReply()).toBe(text.help("vendor"));
      expect(t.lastButtons()).toEqual(VENDOR_BUTTONS);

      await t.bot.handleUpdate(textUpdate(vendorChat, "/menu"));
      expect(t.lastReply()).toBe("What would you like to do?");
      expect(t.lastButtons()).toEqual(VENDOR_BUTTONS);
    });
  });

  it("each button gives the right reply, Cash out makes a draft only, and none calls the model", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await fundWallet(tx, vendor.id, 1_412_900);
      await setBankDetails(vendor.id, {
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123451234",
        accountName: "MAMA TOLU",
      });
      const vendorChat = newChatId();
      await setTelegramChat(vendor.id, vendorChat);

      const student = await createUser(tx, { phone: uniquePhone() });
      const studentChat = newChatId();
      await setTelegramChat(student.id, studentChat);

      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const t = fakeBot();

      await t.bot.handleUpdate(callbackUpdate(vendorChat, "m:balance"));
      expect(t.lastReply()).toBe("Your balance\nWallet ₦14,129\nOffline money ₦0");

      await t.bot.handleUpdate(callbackUpdate(vendorChat, "m:today"));
      expect(t.lastReply()).toBe("No payments yet today.");

      await t.bot.handleUpdate(callbackUpdate(vendorChat, "m:ask"));
      expect(t.lastReply()).toContain('"How much did I make today?"');
      expect(t.lastReply()).toContain('"Show my last 5 payments"');
      expect(t.lastReply()).toContain('"Did my last cash-out go through?"');

      await t.bot.handleUpdate(callbackUpdate(vendorChat, "m:help"));
      expect(t.lastReply()).toBe(text.help("vendor"));
      expect(t.lastButtons()).toEqual(VENDOR_BUTTONS);

      await t.bot.handleUpdate(callbackUpdate(vendorChat, "m:cashout"));
      expect(t.lastReply()).toBe("Cash out ₦14,129 to GTBank ••1234?");
      const confirm = t.lastButtons().find((d) => d.startsWith("pd:c:"));
      expect(confirm).toBeDefined();
      const draftId = confirm!.slice("pd:c:".length);
      expect(t.lastButtons()).toEqual([
        draftData.confirm(draftId),
        draftData.cancel(draftId),
        "pd:a",
      ]);
      const drafts = await tx.select().from(payoutDrafts).where(eq(payoutDrafts.id, draftId));
      expect(drafts).toHaveLength(1);
      expect(drafts[0]!.status).toBe("open");
      expect(drafts[0]!.amountKobo).toBe(1_412_900);
      expect(requestPayout).not.toHaveBeenCalled();

      await t.bot.handleUpdate(callbackUpdate(studentChat, "m:balance"));
      expect(t.lastReply()).toMatch(/^Your balance/);

      await t.bot.handleUpdate(callbackUpdate(studentChat, "m:today"));
      expect(t.lastReply()).toBe("No payments yet today.");

      await t.bot.handleUpdate(callbackUpdate(studentChat, "m:ask"));
      expect(t.lastReply()).toContain('"How much did I spend today?"');
      expect(t.lastReply()).toContain('"Show my last 5 payments"');
      expect(t.lastReply()).not.toContain("cash-out");

      await t.bot.handleUpdate(callbackUpdate(studentChat, "m:help"));
      expect(t.lastReply()).toBe(text.help("student"));
      expect(t.lastButtons()).toEqual(STUDENT_BUTTONS);

      expect(t.answers()).toHaveLength(9);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  it("a student who sends m:cashout gets the vendors-only reply", async () => {
    await withTestTx(async (tx) => {
      const student = await createUser(tx, { phone: uniquePhone() });
      const chat = newChatId();
      await setTelegramChat(student.id, chat);
      const t = fakeBot();

      await t.bot.handleUpdate(callbackUpdate(chat, "m:cashout"));
      expect(t.answers()).toEqual([""]);
      expect(t.lastReply()).toBe(text.cashoutVendorsOnly);
      expect(requestPayout).not.toHaveBeenCalled();
      const drafts = await tx
        .select()
        .from(payoutDrafts)
        .where(eq(payoutDrafts.userId, student.id));
      expect(drafts).toHaveLength(0);
    });
  });

  it("paused users can use m:balance and m:help, but /menu and other buttons give the paused reply", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { role: "vendor", frozen: true, phone: uniquePhone() });
      const chat = newChatId();
      await setTelegramChat(user.id, chat);
      const t = fakeBot();

      await t.bot.handleUpdate(textUpdate(chat, "/menu"));
      expect(t.lastReply()).toBe(text.frozen);

      const repliesBefore = t.replies().length;
      for (const data of ["m:today", "m:cashout", "m:ask"]) {
        await t.bot.handleUpdate(callbackUpdate(chat, data));
      }
      expect(t.answers()).toEqual([text.frozen, text.frozen, text.frozen]);
      expect(t.replies()).toHaveLength(repliesBefore);
      expect(requestPayout).not.toHaveBeenCalled();

      await t.bot.handleUpdate(callbackUpdate(chat, "m:balance"));
      expect(t.lastReply()).toMatch(/^Your balance/);

      await t.bot.handleUpdate(callbackUpdate(chat, "m:help"));
      expect(t.lastReply()).toBe(text.help("vendor"));
      expect(t.lastButtons()).toEqual(VENDOR_BUTTONS);
    });
  });

  it("unlinked users get only linking instructions for /menu and shortcut buttons", async () => {
    await withTestTx(async () => {
      const chat = newChatId();
      const t = fakeBot();

      await t.bot.handleUpdate(textUpdate(chat, "/menu"));
      for (const data of VENDOR_BUTTONS) {
        await t.bot.handleUpdate(callbackUpdate(chat, data));
      }
      expect(t.replies()).toEqual(Array(6).fill(text.instructions));
      expect(
        t.calls.filter((c) => c.method === "setMyCommands" || c.method === "deleteMyCommands"),
      ).toHaveLength(0);
    });
  });

  it("linking a vendor sets their chat menu; linking a student and /unlink clear it", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const student = await createUser(tx, { phone: uniquePhone() });
      const chat = newChatId();
      const t = fakeBot();

      await t.bot.handleUpdate(textUpdate(chat, `/link ${(await createLinkCode(vendor.id)).code}`));
      const setCalls = () => t.calls.filter((c) => c.method === "setMyCommands");
      const deleteCalls = () => t.calls.filter((c) => c.method === "deleteMyCommands");

      expect(setCalls()).toHaveLength(1);
      expect(setCalls()[0]!.payload).toEqual({
        commands: VENDOR_COMMANDS,
        scope: { type: "chat", chat_id: chat },
      });
      expect(deleteCalls()).toHaveLength(0);

      await t.bot.handleUpdate(textUpdate(chat, "/start"));
      await t.bot.handleUpdate(textUpdate(chat, "/menu"));
      expect(setCalls()).toHaveLength(3);

      await t.bot.handleUpdate(textUpdate(chat, "/unlink"));
      expect(deleteCalls()).toHaveLength(1);
      expect(deleteCalls()[0]!.payload).toEqual({
        scope: { type: "chat", chat_id: chat },
      });

      await t.bot.handleUpdate(
        textUpdate(chat, `/link ${(await createLinkCode(student.id)).code}`),
      );
      expect(setCalls()).toHaveLength(3);
      expect(deleteCalls()).toHaveLength(2);
      expect(deleteCalls()[1]!.payload).toEqual({
        scope: { type: "chat", chat_id: chat },
      });

      await t.bot.handleUpdate(textUpdate(chat, "/unlink"));
      expect(deleteCalls()).toHaveLength(3);
    });
  });

  it("a failed setMyCommands or deleteMyCommands still lets the reply through and logs the error", async () => {
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, {
        name: "Mama Tolu",
        role: "vendor",
        phone: uniquePhone(),
      });
      const chat = newChatId();
      const t = fakeBot();
      t.bot.api.config.use(async (prev, method, payload, signal) => {
        if (method === "setMyCommands" || method === "deleteMyCommands") {
          throw new Error("telegram menu unavailable");
        }
        return prev(method, payload, signal);
      });
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      await t.bot.handleUpdate(textUpdate(chat, `/link ${(await createLinkCode(vendor.id)).code}`));
      expect(t.lastReply()).toBe("You're connected, Mama. Try /balance.");
      expect(t.lastButtons()).toEqual(VENDOR_BUTTONS);

      await t.bot.handleUpdate(textUpdate(chat, "/start"));
      expect(t.lastReply()).toBe(text.help("vendor"));

      await t.bot.handleUpdate(textUpdate(chat, "/menu"));
      expect(t.lastReply()).toBe("What would you like to do?");

      await t.bot.handleUpdate(textUpdate(chat, "/unlink"));
      expect(t.lastReply()).toBe(text.unlinked);
      expect(log).toHaveBeenCalledTimes(4);
    });
  });
});
