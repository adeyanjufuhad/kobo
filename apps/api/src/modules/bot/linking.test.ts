// TASK-02 §9 linking.test.ts: codes, the wrong-code throttle and one chat ↔ one user.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createUser } from "../../../test/fixtures";
import { fakeBot, newChatId, textUpdate } from "../../../test/fixtures/telegram/fake";
import { getUser, getUserByTelegramChat } from "../auth";
import { text } from "./format";
import { CODE_TTL_MS, createLinkCode, resetLinkThrottle } from "./linking";

beforeEach(() => resetLinkThrottle());
afterAll(async () => closeTestDb());

describe("linking", () => {
  it("a valid code links the chat, once", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { name: "Tolu Adebayo" });
      const { code, expiresAt } = await createLinkCode(user.id);
      expect(code).toMatch(/^\d{6}$/);
      expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(CODE_TTL_MS - 5_000);

      const t = fakeBot();
      const chat = newChatId();
      await t.bot.handleUpdate(textUpdate(chat, `/start ${code}`));
      expect(t.lastReply()).toBe("You're connected, Tolu. Try /balance.");
      expect((await getUserByTelegramChat(chat))?.id).toBe(user.id);

      const other = newChatId();
      await t.bot.handleUpdate(textUpdate(other, `/link ${code}`));
      expect(t.lastReply()).toBe(text.badCode);
      expect(await getUserByTelegramChat(other)).toBeNull();
    });
  });

  it("creating a new code replaces the old one", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx);
      const first = await createLinkCode(user.id);
      const second = await createLinkCode(user.id);
      const t = fakeBot();
      const chat = newChatId();
      if (first.code !== second.code) {
        await t.bot.handleUpdate(textUpdate(chat, `/link ${first.code}`));
        expect(t.lastReply()).toBe(text.badCode);
      }
      await t.bot.handleUpdate(textUpdate(chat, `/link ${second.code}`));
      expect((await getUserByTelegramChat(chat))?.id).toBe(user.id);
    });
  });

  it("refuses an expired code", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx);
      const { code } = await createLinkCode(user.id, new Date(Date.now() - CODE_TTL_MS - 1_000));
      const t = fakeBot();
      const chat = newChatId();
      await t.bot.handleUpdate(textUpdate(chat, `/link ${code}`));
      expect(t.lastReply()).toBe(text.badCode);
      expect(await getUserByTelegramChat(chat)).toBeNull();
    });
  });

  it("ignores a chat after 5 wrong codes in an hour, even with a right one", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx);
      const t = fakeBot();
      const chat = newChatId();
      for (let i = 0; i < 5; i++) await t.bot.handleUpdate(textUpdate(chat, "/link abcdef"));
      expect(t.replies()).toEqual(Array(5).fill(text.badCode));

      const { code } = await createLinkCode(user.id);
      await t.bot.handleUpdate(textUpdate(chat, `/link ${code}`));
      await t.bot.handleUpdate(textUpdate(chat, "hello"));
      expect(t.replies()).toHaveLength(5);
      expect(await getUserByTelegramChat(chat)).toBeNull();
    });
  });

  it("relinking a chat moves it to the new user", async () => {
    await withTestTx(async (tx) => {
      const a = await createUser(tx, { name: "Ada Obi" });
      const b = await createUser(tx, { name: "Bayo Ade" });
      const t = fakeBot();
      const chat = newChatId();
      await t.bot.handleUpdate(textUpdate(chat, `/link ${(await createLinkCode(a.id)).code}`));
      await t.bot.handleUpdate(textUpdate(chat, `/link ${(await createLinkCode(b.id)).code}`));
      expect(t.lastReply()).toBe("You're connected, Bayo. Try /balance.");
      expect((await getUserByTelegramChat(chat))?.id).toBe(b.id);
      expect((await getUser(a.id))?.telegramLinked).toBe(false);
    });
  });

  it("an unlinked chat only ever gets the instructions", async () => {
    await withTestTx(async () => {
      const t = fakeBot();
      const chat = newChatId();
      for (const message of ["hello", "/balance", "/cashout", "/today", "/start"]) {
        await t.bot.handleUpdate(textUpdate(chat, message));
      }
      expect(t.replies()).toEqual(Array(5).fill(text.instructions));
    });
  });

  it("/unlink disconnects the chat", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx);
      const t = fakeBot();
      const chat = newChatId();
      await t.bot.handleUpdate(textUpdate(chat, `/link ${(await createLinkCode(user.id)).code}`));
      await t.bot.handleUpdate(textUpdate(chat, "/unlink"));
      expect(t.lastReply()).toBe(text.unlinked);
      expect(await getUserByTelegramChat(chat)).toBeNull();
      await t.bot.handleUpdate(textUpdate(chat, "/balance"));
      expect(t.lastReply()).toBe(text.instructions);
    });
  });
});
