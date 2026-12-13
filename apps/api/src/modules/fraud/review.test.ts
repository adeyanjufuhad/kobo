// TASK-04 (Habeeb) §6 review.test.ts, with a fake chat (TEST-2): valid answers are saved and
// sent, bad ones fall back to needs_human, rate limits are retried by the cron, then give up.
import type { ChatResult } from "../ai";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createUser, issueTestAllowance, payOffline, uniquePhone } from "../../../test/fixtures";
import type { Tx } from "../../db/client";
import { AiError, chat } from "../ai";
import { sendTelegram } from "../bot";
import { settleTokens } from "../settlement/service";
import { fraudCases } from "./schema";
import { retryPendingReviews } from "./service";

vi.mock("../ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ai")>()),
  chat: vi.fn(),
}));
vi.mock("../bot", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../bot")>()),
  sendTelegram: vi.fn(async () => "sent" as const),
}));

const REVIEW = {
  summary: "Seq 1 was signed twice, 40 seconds apart, at two vendors.",
  messageToUser:
    "A payment from your offline money was used twice, so your account is paused while a person checks. Reply here if your phone was restored from a backup.",
  suggestedAction: "keep_frozen",
  confidence: "high",
  likelyInnocentReason: "",
};
const answer = (content: string | null): ChatResult => ({
  message: { role: "assistant", content },
  model: "openai/gpt-oss-120b",
  usage: { promptTokens: 900, completionTokens: 120 },
});
const fakeChat = vi.mocked(chat);

beforeEach(() => {
  fakeChat.mockReset();
  vi.mocked(sendTelegram).mockClear();
});
afterAll(async () => closeTestDb());

async function stageDoubleSpend(tx: Tx) {
  const v1 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
  const v2 = await createUser(tx, {
    role: "vendor",
    phone: uniquePhone(),
    businessName: "Seun's Printing",
  });
  const a = await issueTestAllowance(tx, { fundKobo: 130_000, amountKobo: 100_000 });
  await settleTokens([payOffline(a.state, a.device.privateKey, v1, 80_000).token], {
    userId: v1.id,
  });
  await settleTokens([payOffline(a.state, a.device.privateKey, v2, 80_000).token], {
    userId: v2.id,
  });
  const [row] = await tx.select().from(fraudCases).where(eq(fraudCases.payerId, a.payer.id));
  return { payerId: a.payer.id, caseId: row!.id };
}

const load = async (tx: Tx, id: string) =>
  (await tx.select().from(fraudCases).where(eq(fraudCases.id, id)))[0]!;

describe("fraud review", () => {
  it("saves a valid answer and sends the message to the payer", async () => {
    await withTestTx(async (tx) => {
      fakeChat.mockResolvedValue(answer(JSON.stringify(REVIEW)));
      const { payerId, caseId } = await stageDoubleSpend(tx);
      expect(await load(tx, caseId)).toMatchObject({
        summary: REVIEW.summary,
        messageToUser: REVIEW.messageToUser,
        suggestedAction: "keep_frozen",
        confidence: "high",
        likelyInnocentReason: null,
        reviewAttempts: 1,
        status: "open",
      });
      expect(sendTelegram).toHaveBeenCalledWith(payerId, REVIEW.messageToUser);
      // One call to the fraud model, strict JSON, no tools (AI_LAYER.md §5.3).
      expect(fakeChat).toHaveBeenCalledTimes(1);
      expect(fakeChat.mock.calls[0]![0]).toMatchObject({
        route: "fraud",
        temperature: 0.2,
        maxCompletionTokens: 800,
        responseFormat: { name: "fraud_review" },
      });
      expect(fakeChat.mock.calls[0]![0].tools).toBeUndefined();
    });
  });

  it("malformed JSON saves needs_human with low confidence", async () => {
    await withTestTx(async (tx) => {
      fakeChat.mockResolvedValue(answer('{"summary": "half an answ'));
      const { caseId } = await stageDoubleSpend(tx);
      expect(await load(tx, caseId)).toMatchObject({
        summary: "The review didn't finish. Look at the evidence.",
        suggestedAction: "needs_human",
        confidence: "low",
      });
      // The payer still hears what happened.
      expect(sendTelegram).toHaveBeenCalledTimes(1);
    });
  });

  it("an answer with a made-up action also falls back", async () => {
    await withTestTx(async (tx) => {
      fakeChat.mockResolvedValue(
        answer(JSON.stringify({ ...REVIEW, suggestedAction: "refund_everyone" })),
      );
      const { caseId } = await stageDoubleSpend(tx);
      expect((await load(tx, caseId)).suggestedAction).toBe("needs_human");
    });
  });

  it("rate limited leaves the summary null; the retry cron completes it", async () => {
    await withTestTx(async (tx) => {
      fakeChat.mockRejectedValueOnce(new AiError("rate_limited"));
      const { caseId } = await stageDoubleSpend(tx);
      expect(await load(tx, caseId)).toMatchObject({ summary: null, reviewAttempts: 1 });
      expect(sendTelegram).not.toHaveBeenCalled();

      fakeChat.mockResolvedValue(answer(JSON.stringify(REVIEW)));
      expect(await retryPendingReviews()).toEqual({ attempted: 1, reviewed: 1 });
      expect(await load(tx, caseId)).toMatchObject({ summary: REVIEW.summary, reviewAttempts: 2 });
      expect(sendTelegram).toHaveBeenCalledTimes(1);

      // Nothing left to retry.
      expect(await retryPendingReviews()).toEqual({ attempted: 0, reviewed: 0 });
    });
  });

  it("after 5 failed attempts, saves the fallback", async () => {
    await withTestTx(async (tx) => {
      fakeChat.mockRejectedValue(new AiError("rate_limited"));
      const { caseId } = await stageDoubleSpend(tx);
      for (let i = 0; i < 3; i += 1) await retryPendingReviews();
      expect(await load(tx, caseId)).toMatchObject({ summary: null, reviewAttempts: 4 });

      await retryPendingReviews();
      expect(await load(tx, caseId)).toMatchObject({
        summary: "The review didn't finish. Look at the evidence.",
        suggestedAction: "needs_human",
        reviewAttempts: 5,
      });
      expect(fakeChat).toHaveBeenCalledTimes(5);
    });
  });
});
