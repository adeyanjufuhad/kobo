import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as store from "../lib/store";
import { BATCH_SIZE, pendingCount, syncNow } from "../lib/sync";
import { makeRequest, pay } from "./fixtures";

type Result = Record<string, unknown> & { token: string };
let answer: (tokens: string[]) => Result[] | "offline";
let settleCalls: { tokens: string[]; pending: string | null }[];

beforeEach(() => {
  settleCalls = [];
  answer = (tokens) =>
    tokens.map((token, i) => ({
      token,
      status: "settled",
      allowanceId: "x",
      seq: i + 1,
      amountKobo: 1,
    }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (req: Request) => {
      const url = new URL(req.url);
      if (url.pathname !== "/api/v1/settlements") return new Response(null, { status: 503 });
      const { tokens } = (await req.json()) as { tokens: string[] };
      settleCalls.push({ tokens, pending: req.headers.get("X-Kobo-Pending-Count") });
      const results = answer(tokens);
      if (results === "offline") throw new TypeError("Failed to fetch");
      return Response.json({ results });
    }),
  );
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function receive(tokens: string[]) {
  for (const [i, token] of tokens.entries()) {
    await store.receivePayment(
      { token, receivedAt: 1_765_000_000 + i, amountKobo: 80_000, status: "waiting" },
      "aa",
      i + 1,
    );
  }
}

const statusOf = async (token: string) =>
  (await store.getOutbox()).find((o) => o.token === token)?.status;

describe("syncNow", () => {
  it("maps every result status", async () => {
    await receive(["t-settled", "t-duplicate", "t-double", "t-invalid"]);
    answer = () => [
      { token: "t-settled", status: "settled", allowanceId: "aa", seq: 1, amountKobo: 80_000 },
      { token: "t-duplicate", status: "duplicate", allowanceId: "aa", seq: 2 },
      { token: "t-double", status: "double_spend", allowanceId: "aa", seq: 3 },
      { token: "t-invalid", status: "invalid", reason: "bad_token_signature" },
    ];

    const summary = await syncNow();

    expect(summary).toEqual({ sent: 4, settled: 3, rejected: 1, complete: true });
    expect(await statusOf("t-settled")).toBe("settled");
    expect(await statusOf("t-duplicate")).toBe("settled");
    expect(await statusOf("t-double")).toBe("settled");
    const invalid = (await store.getOutbox()).find((o) => o.token === "t-invalid");
    expect(invalid).toMatchObject({ status: "rejected", reason: "bad_token_signature" });
    expect(await pendingCount()).toBe(0);
  });

  it("marks the payer's own payments synced, so they aren't sent again", async () => {
    const first = pay(makeRequest());
    const second = pay(makeRequest(), first.state);
    await store.saveAllowance(second.state);
    answer = (tokens) =>
      tokens.map((token, i) => ({
        token,
        status: "settled",
        allowanceId: second.state.allowanceId,
        seq: i + 1,
        amountKobo: 80_000,
      }));

    expect(await pendingCount()).toBe(2);
    await syncNow();
    expect((await store.getOpenAllowance())?.syncedSeqs).toEqual([1, 2]);
    expect(await pendingCount()).toBe(0);
  });

  it("uploads in batches of 50 and sends how many are still waiting", async () => {
    const tokens = Array.from({ length: 120 }, (_, i) => `t-${String(i).padStart(3, "0")}`);
    await receive(tokens);

    await syncNow();

    expect(BATCH_SIZE).toBe(50);
    expect(settleCalls.map((c) => c.tokens.length)).toEqual([50, 50, 20]);
    expect(settleCalls.map((c) => c.pending)).toEqual(["120", "70", "20"]);
    expect(new Set(settleCalls.flatMap((c) => c.tokens)).size).toBe(120);
    expect(await pendingCount()).toBe(0);
  });

  it("survives a network error and keeps what didn't go", async () => {
    await receive(Array.from({ length: 60 }, (_, i) => `n-${String(i).padStart(2, "0")}`));
    let call = 0;
    const ok = answer;
    answer = (tokens) => (++call === 1 ? ok(tokens) : "offline");

    const summary = await syncNow();

    expect(summary).toMatchObject({ sent: 50, settled: 50, complete: false });
    expect(await pendingCount()).toBe(10);
  });

  it("does nothing when nothing is waiting", async () => {
    expect(await syncNow()).toEqual({ sent: 0, settled: 0, rejected: 0, complete: true });
    expect(settleCalls).toEqual([]);
  });
});
