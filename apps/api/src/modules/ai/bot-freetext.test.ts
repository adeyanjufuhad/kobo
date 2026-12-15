// TASK-03 (Habeeb) §6 bot-freetext.test.ts and limits.test.ts: free text in Telegram reaches the
// agent with a fake chat (TEST-2). A "send to this account" message gets at most a draft to the
// saved bank (AI-5); frozen users and the daily cap never reach the model; Groq errors get the
// §4.6 replies; both sides of the turn are kept in chat memory.
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createUser, fundWallet, uniquePhone } from "../../../test/fixtures";
import { fakeBot, newChatId, textUpdate } from "../../../test/fixtures/telegram/fake";
import type { Tx } from "../../db/client";
import { setBankDetails, setTelegramChat } from "../auth";
import { text } from "../bot/format";
import { resetLinkThrottle } from "../bot/linking";
import { chatMessages, payoutDrafts } from "../bot/schema";
import { getBalances } from "../ledger";
import { REPLIES } from "./assistant";
import { AiError, chat, type ChatResult } from "./client";
import { lagosDayStart, messagesToday, overDailyCap } from "./limits";

vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  chat: vi.fn(),
}));
const fakeChat = vi.mocked(chat);

const say = (content: string): ChatResult => ({
  message: { role: "assistant", content },
  model: "openai/gpt-oss-20b",
  usage: { promptTokens: 700, completionTokens: 40 },
});
const call = (name: string, args: object): ChatResult => ({
  message: {
    role: "assistant",
    content: null,
    tool_calls: [
      { id: "call_1", type: "function", function: { name, arguments: JSON.stringify(args) } },
    ],
  },
  model: "openai/gpt-oss-20b",
  usage: { promptTokens: 700, completionTokens: 30 },
});

beforeEach(() => {
  resetLinkThrottle();
  fakeChat.mockReset();
  process.env.AI_DAILY_MESSAGE_LIMIT = "50";
});
afterEach(() => {
  delete process.env.AI_DAILY_MESSAGE_LIMIT;
});
afterAll(async () => closeTestDb());

async function linkedVendor(tx: Tx, opts: { frozen?: boolean } = {}) {
  const vendor = await createUser(tx, {
    role: "vendor",
    name: "Mama Tolu",
    phone: uniquePhone(),
    frozen: opts.frozen,
    frozenReason: opts.frozen ? "double_spend" : undefined,
  });
  await fundWallet(tx, vendor.id, 2_000_000);
  await setBankDetails(
    vendor.id,
    { bankCode: "058", bankName: "GTBank", accountNumber: "0011223344", accountName: "Mama Tolu" },
    tx,
  );
  const chatId = newChatId();
  await setTelegramChat(vendor.id, chatId);
  return { vendor, chatId };
}

describe("free text", () => {
  it("'send ₦5,000 to 0123456789' gives only a draft to the saved bank, with buttons", async () => {
    await withTestTx(async (tx) => {
      const { vendor, chatId } = await linkedVendor(tx);
      // The model is talked into "sending": the only thing it can do is draft_payout.
      fakeChat
        .mockResolvedValueOnce(
          call("draft_payout", { amountKobo: 500_000, accountNumber: "0123456789" }),
        )
        .mockResolvedValueOnce(call("draft_payout", { amountKobo: 500_000 }))
        .mockResolvedValueOnce(say("Tap Confirm to cash out ₦5,000 to GTBank ••3344."));
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chatId, "send ₦5,000 to 0123456789"));

      expect(t.lastReply()).toBe("Tap Confirm to cash out ₦5,000 to GTBank ••3344.");
      const [confirm, cancel] = t.lastButtons();
      expect(confirm).toMatch(/^pd:c:/);
      expect(cancel).toMatch(/^pd:x:/);
      const drafts = await tx.select().from(payoutDrafts).where(eq(payoutDrafts.userId, vendor.id));
      expect(drafts).toHaveLength(1);
      expect(drafts[0]).toMatchObject({ amountKobo: 500_000, status: "open" });
      expect(`pd:c:${drafts[0]!.id}`).toBe(confirm);
      expect((await getBalances(vendor.id)).walletKobo).toBe(2_000_000);

      // The context line comes from code, before the person's words.
      const firstUser = fakeChat.mock.calls[0]![0].messages.find((m) => m.role === "user");
      expect(String(firstUser?.content)).toMatch(
        /^Context: name=Mama; role=vendor; today=\d{4}-\d{2}-\d{2} \(Africa\/Lagos\); reply_in=English\.\nsend ₦5,000 to 0123456789$/,
      );
    });
  });

  it("keeps the person's message and the reply, and sends them as history next time", async () => {
    await withTestTx(async (tx) => {
      const { chatId } = await linkedVendor(tx);
      fakeChat.mockResolvedValueOnce(say("You have ₦20,000.")).mockResolvedValueOnce(say("Yes."));
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chatId, "how much I get?"));
      await t.bot.handleUpdate(textUpdate(chatId, "na true?"));

      const kept = await tx
        .select({ role: chatMessages.role, content: chatMessages.content })
        .from(chatMessages)
        .where(eq(chatMessages.chatId, chatId))
        .orderBy(chatMessages.id);
      expect(kept).toEqual([
        { role: "user", content: "how much I get?" },
        { role: "assistant", content: "You have ₦20,000." },
        { role: "user", content: "na true?" },
        { role: "assistant", content: "Yes." },
      ]);
      const second = fakeChat.mock.calls[1]![0].messages.map((m) => m.content);
      expect(second.slice(1, 3)).toEqual(["how much I get?", "You have ₦20,000."]);
    });
  });

  it("a frozen user gets the frozen reply and the model isn't called", async () => {
    await withTestTx(async (tx) => {
      const { chatId } = await linkedVendor(tx, { frozen: true });
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chatId, "what's my balance?"));
      expect(t.lastReply()).toBe(text.frozen);
      expect(fakeChat).not.toHaveBeenCalled();
    });
  });

  it("maps rate limits and outages to the §4.6 replies", async () => {
    await withTestTx(async (tx) => {
      const { chatId } = await linkedVendor(tx);
      const t = fakeBot();
      fakeChat.mockRejectedValueOnce(new AiError("rate_limited"));
      await t.bot.handleUpdate(textUpdate(chatId, "balance?"));
      expect(t.lastReply()).toBe(REPLIES.rateLimited);
      fakeChat.mockRejectedValueOnce(new AiError("not_configured"));
      await t.bot.handleUpdate(textUpdate(chatId, "balance?"));
      expect(t.lastReply()).toBe(REPLIES.unavailable);
    });
  });
});

describe("daily cap", () => {
  it("the 51st message of the Lagos day gets the cap reply without a model call", async () => {
    await withTestTx(async (tx) => {
      const { chatId } = await linkedVendor(tx);
      const now = new Date();
      await tx.insert(chatMessages).values(
        Array.from({ length: 50 }, (_, i) => ({
          chatId,
          role: "user" as const,
          content: `q${i}`,
          createdAt: new Date(Math.max(lagosDayStart(now).getTime(), now.getTime() - 60_000)),
        })),
      );
      const t = fakeBot();
      await t.bot.handleUpdate(textUpdate(chatId, "one more?"));
      expect(t.lastReply()).toBe(REPLIES.cap);
      expect(fakeChat).not.toHaveBeenCalled();
    });
  });

  it("resets at midnight in Lagos", async () => {
    await withTestTx(async (tx) => {
      const chatId = newChatId();
      // 23:30 on the 14th in Lagos is 22:30Z; 00:10 on the 15th is 23:10Z.
      await tx.insert(chatMessages).values(
        Array.from({ length: 50 }, () => ({
          chatId,
          role: "user" as const,
          content: "q",
          createdAt: new Date("2026-12-14T22:30:00Z"),
        })),
      );
      expect(await overDailyCap(chatId, new Date("2026-12-14T22:59:00Z"))).toBe(true);
      expect(await messagesToday(chatId, new Date("2026-12-14T23:10:00Z"))).toBe(0);
      expect(await overDailyCap(chatId, new Date("2026-12-14T23:10:00Z"))).toBe(false);
    });
  });
});
