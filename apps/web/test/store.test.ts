import { afterEach, describe, expect, it, vi } from "vitest";
import * as store from "../lib/store";

const item = (token: string): store.OutboxItem => ({
  token,
  receivedAt: 1_765_000_000,
  amountKobo: 80_000,
  status: "waiting",
});

describe("store.receivePayment", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes the outbox item and the received key together", async () => {
    await store.receivePayment(item("tok-1"), "aa11", 1);
    expect((await store.getOutbox()).map((o) => o.token)).toEqual(["tok-1"]);
    expect([...(await store.getReceivedKeys())]).toEqual(["aa11:1"]);
  });

  it("writes neither when one write fails", async () => {
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore["put"]>
    ) {
      if (this.name === "received") throw new DOMException("disk full", "QuotaExceededError");
      return put.apply(this, args);
    });

    await expect(store.receivePayment(item("tok-2"), "bb22", 1)).rejects.toThrow("disk full");
    vi.restoreAllMocks();

    expect(await store.getOutbox()).toEqual([]);
    expect(store.receivedKey("bb22", 1)).toBe("bb22:1");
    expect((await store.getReceivedKeys()).size).toBe(0);
  });

  it("updates an outbox item's status", async () => {
    await store.receivePayment(item("tok-3"), "cc33", 4);
    await store.updateOutbox("tok-3", { status: "rejected", reason: "bad_token_signature" });
    expect(await store.getOutbox()).toEqual([
      { ...item("tok-3"), status: "rejected", reason: "bad_token_signature" },
    ]);
  });
});
