import { describe, expect, it } from "vitest";
import {
  createPaymentToken,
  decodeAllowance,
  tokenKey,
  toHex,
  type PayerState,
} from "../src/index";
import { decodeToken } from "../src/token";
import {
  DEVICE_KEY,
  deepFreeze,
  EXPIRES_AT,
  fill,
  freshState,
  makeAllowance,
  makeRequest,
  NOW,
  rawRequest,
  VENDOR_ID,
} from "./fixtures";

const pay = (state: PayerState, request = makeRequest(), now = NOW) =>
  createPaymentToken(state, request, DEVICE_KEY, now);

describe("newPayerState", () => {
  it("starts empty", () => {
    const allowance = makeAllowance();
    expect(freshState()).toEqual({
      allowance,
      allowanceId: "11".repeat(16),
      amountKobo: 500_000,
      maxPaymentKobo: 200_000,
      expiresAt: EXPIRES_AT,
      nextSeq: 1,
      cumulativeKobo: 0,
      usedRequestIds: [],
      spentLog: [],
      syncedSeqs: [],
      closed: false,
    });
  });
});

describe("createPaymentToken", () => {
  it("numbers payments 1, 2 and adds up the total", () => {
    const first = pay(freshState());
    if (!first.ok) throw new Error(first.error);
    const second = pay(
      first.state,
      makeRequest({ requestId: fill(0x22, 8), amountKobo: 50_000 }),
      NOW + 60,
    );
    if (!second.ok) throw new Error(second.error);

    expect(tokenKey(first.token).seq).toBe(1);
    expect(tokenKey(second.token).seq).toBe(2);
    expect(second.state.nextSeq).toBe(3);
    expect(second.state.cumulativeKobo).toBe(130_000);
    expect(second.state.usedRequestIds).toEqual(["21".repeat(8), "22".repeat(8)]);
    expect(second.state.spentLog).toEqual([first.token, second.token]);

    const t = decodeToken(second.token);
    expect(t.amountKobo).toBe(50_000);
    expect(t.cumulativeKobo).toBe(130_000);
    expect(t.vendorId).toBe(VENDOR_ID);
    expect(toHex(t.requestId)).toBe("22".repeat(8));
    expect(t.createdAt).toBe(NOW + 60);
    expect(t.allowance.text).toBe(makeAllowance());
  });

  it("embeds the allowance as a nested array, not as text", () => {
    const r = pay(freshState());
    if (!r.ok) throw new Error(r.error);
    const t = decodeToken(r.token);
    expect(Array.isArray(t.allowance.message[0])).toBe(true);
    expect(toHex(t.allowance.raw)).toBe(toHex(decodeAllowance(makeAllowance()).raw));
  });

  it("never mutates the state it was given", () => {
    const state = deepFreeze(freshState());
    const snapshot = JSON.stringify(state);
    const r = pay(state);
    expect(r.ok).toBe(true);
    expect(JSON.stringify(state)).toBe(snapshot);
    if (r.ok) expect(r.state).not.toBe(state);
  });

  it("refuses a bad request", () => {
    expect(pay(freshState(), "KOBO1.nope")).toEqual({ ok: false, error: "bad_request" });
    expect(pay(freshState(), makeAllowance())).toEqual({ ok: false, error: "bad_request" });
  });

  it("refuses when the allowance is closed", () => {
    expect(pay({ ...freshState(), closed: true })).toEqual({
      ok: false,
      error: "allowance_closed",
    });
  });

  it("refuses when the allowance has expired", () => {
    expect(pay(freshState(), makeRequest(), EXPIRES_AT)).toMatchObject({ ok: true });
    expect(pay(freshState(), makeRequest(), EXPIRES_AT + 1)).toEqual({
      ok: false,
      error: "allowance_expired",
    });
  });

  it("refuses over the per-payment limit", () => {
    const state = freshState({ maxPaymentKobo: 50_000 });
    expect(pay(state)).toEqual({ ok: false, error: "over_payment_limit" });
  });

  it("refuses under the minimum", () => {
    // createRequest won't make one, so this is what a modified vendor app could send.
    const low = rawRequest({ amountKobo: 4_999 });
    expect(pay(freshState(), low)).toEqual({ ok: false, error: "under_payment_minimum" });
  });

  it("refuses when there isn't enough offline money", () => {
    // ₦1,000 allowance, paying ₦800: ₦200 already spent is the most that still fits.
    const state = { ...freshState({ amountKobo: 100_000 }), cumulativeKobo: 20_000 };
    expect(pay(state)).toMatchObject({ ok: true });
    expect(pay({ ...state, cumulativeKobo: 20_001 })).toEqual({
      ok: false,
      error: "not_enough_offline_money",
    });
  });

  it("refuses to pay the same request twice", () => {
    const first = pay(freshState());
    if (!first.ok) throw new Error(first.error);
    expect(pay(first.state)).toEqual({ ok: false, error: "already_paid_this_request" });
  });
});
