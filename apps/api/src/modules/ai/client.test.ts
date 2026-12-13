// TASK-03 (Habeeb) §6 client.test.ts, with fetch stubbed (TEST-2: Groq is never called):
// 429 on the chat model → one retry on the fraud model; 429 twice → rate_limited; one ai_calls
// row per attempt.
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createUser, uniquePhone } from "../../../test/fixtures";
import { AiError, chat, chatModel, fraudModel } from "./client";
import { aiCalls } from "./schema";

const fetchMock = vi.fn<typeof fetch>();
const ok = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json", "x-ratelimit-remaining-tokens": "7400" },
  });
const tooMany = () => new Response("{}", { status: 429 });
const completion = {
  choices: [{ message: { role: "assistant", content: "Hi", reasoning: "thinking out loud" } }],
  usage: { prompt_tokens: 812, completion_tokens: 21 },
};

let savedKey: string | undefined;
beforeEach(() => {
  savedKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "gsk_test_not_real";
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (savedKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = savedKey;
});
afterAll(async () => closeTestDb());

const ask = (userId: string) =>
  chat({
    route: "assistant",
    userId,
    messages: [{ role: "user", content: "hi" }],
    maxCompletionTokens: 512,
    temperature: 0.3,
  });

describe("chat", () => {
  it("retries a 429 once on the fraud model and logs both attempts", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      fetchMock.mockResolvedValueOnce(tooMany()).mockResolvedValueOnce(ok(completion));
      const result = await ask(user.id);

      expect(result.model).toBe(fraudModel());
      // gpt-oss's reasoning is never sent back to the model.
      expect(result.message).toEqual({ role: "assistant", content: "Hi" });
      const bodies = fetchMock.mock.calls.map((c) => JSON.parse(String(c[1]!.body)));
      expect(bodies.map((b) => b.model)).toEqual([chatModel(), fraudModel()]);
      expect(bodies[0].reasoning_effort).toBe("low");

      const rows = await tx.select().from(aiCalls).where(eq(aiCalls.userId, user.id));
      expect(rows.map((r) => [r.model, r.status]).sort()).toEqual(
        [
          [chatModel(), "rate_limited"],
          [fraudModel(), "ok"],
        ].sort(),
      );
      const okRow = rows.find((r) => r.status === "ok")!;
      expect(okRow).toMatchObject({ promptTokens: 812, completionTokens: 21, route: "assistant" });
      expect(okRow.remainingTokensPerMin).toBe(7400);
    });
  });

  it("throws rate_limited when both models answer 429", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      fetchMock.mockResolvedValueOnce(tooMany()).mockResolvedValueOnce(tooMany());
      await expect(ask(user.id)).rejects.toMatchObject({ code: "rate_limited" });
      const rows = await tx.select().from(aiCalls).where(eq(aiCalls.userId, user.id));
      expect(rows.map((r) => r.status)).toEqual(["rate_limited", "rate_limited"]);
    });
  });

  it("throws unavailable on a 5xx or a network error, without retrying", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      fetchMock.mockResolvedValueOnce(new Response("", { status: 503 }));
      await expect(ask(user.id)).rejects.toMatchObject({ code: "unavailable" });
      fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
      await expect(ask(user.id)).rejects.toBeInstanceOf(AiError);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
