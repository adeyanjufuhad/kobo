import { describe, expect, it } from "vitest";
import { compareTokens, createPaymentToken, EngineError, tokenKey } from "../src/index";
import { DEVICE_KEY, fill, freshState, makeRequest, NOW, OTHER_VENDOR_ID } from "./fixtures";

function payFresh(request: string) {
  const r = createPaymentToken(freshState(), request, DEVICE_KEY, NOW + 60);
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe("tokenKey", () => {
  it("reads (allowanceId, seq) without verifying", () => {
    expect(tokenKey(payFresh(makeRequest()).token)).toEqual({
      allowanceId: "11".repeat(16),
      seq: 1,
    });
  });

  it("throws malformed for junk", () => {
    expect(() => tokenKey("KOBO1.xx")).toThrow(EngineError);
  });
});

describe("compareTokens", () => {
  it("says same for the same token", () => {
    const { token } = payFresh(makeRequest());
    expect(compareTokens(token, token)).toBe("same");
  });

  it("says double_spend for two different tokens on the same seq", () => {
    const a = payFresh(makeRequest()).token;
    const b = payFresh(makeRequest({ vendorId: OTHER_VENDOR_ID, requestId: fill(0x23, 8) })).token;
    expect(tokenKey(a)).toEqual(tokenKey(b));
    expect(compareTokens(a, b)).toBe("double_spend");
  });

  it("throws for tokens on different seqs", () => {
    const first = payFresh(makeRequest());
    const second = createPaymentToken(
      first.state,
      makeRequest({ requestId: fill(0x22, 8) }),
      DEVICE_KEY,
      NOW + 120,
    );
    if (!second.ok) throw new Error(second.error);
    expect(() => compareTokens(first.token, second.token)).toThrow(EngineError);
  });
});
