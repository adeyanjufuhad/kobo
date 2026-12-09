import { describe, expect, it } from "vitest";
import {
  CLOCK_SLACK_SECONDS,
  createPaymentToken,
  verifyPaymentToken,
  type VerifyContext,
} from "../src/index";
import {
  DEVICE_KEY,
  DEVICE_PUB,
  EXPIRES_AT,
  fill,
  freshState,
  ISSUER_PUB,
  makeAllowance,
  makeRequest,
  NOW,
  OTHER_VENDOR_ID,
  PAYER_ID,
  rawRequest,
  signToken,
  VENDOR_ID,
} from "./fixtures";
import { toHex } from "../src/bytes";

const request = makeRequest();

function realToken() {
  const r = createPaymentToken(freshState(), request, DEVICE_KEY, NOW + 60);
  if (!r.ok) throw new Error(r.error);
  return r.token;
}

const vendorCtx = (over: Partial<VerifyContext> = {}): VerifyContext => ({
  issuerPublicKey: ISSUER_PUB,
  now: NOW + 120,
  vendorId: VENDOR_ID,
  pendingRequest: request,
  hasSeen: () => false,
  mode: "vendor",
  ...over,
});

const serverCtx = (over: Partial<VerifyContext> = {}): VerifyContext => ({
  issuerPublicKey: ISSUER_PUB,
  now: NOW + 120,
  mode: "server",
  ...over,
});

const codeOf = (token: string, ctx: VerifyContext) => {
  const r = verifyPaymentToken(token, ctx);
  return r.ok ? "ok" : r.code;
};

describe("verifyPaymentToken: happy path", () => {
  it("accepts a real token on the vendor's phone and on the server", () => {
    const token = realToken();
    for (const ctx of [vendorCtx(), serverCtx()]) {
      const r = verifyPaymentToken(token, ctx);
      expect(r).toEqual({
        ok: true,
        payment: {
          allowanceId: "11".repeat(16),
          seq: 1,
          payerId: PAYER_ID,
          devicePublicKey: toHex(DEVICE_PUB),
          vendorId: VENDOR_ID,
          requestId: "21".repeat(8),
          amountKobo: 80_000,
          cumulativeKobo: 80_000,
          createdAt: NOW + 60,
          expiresAt: EXPIRES_AT,
          token,
        },
      });
    }
  });

  it("matches the vendor id whatever its case", () => {
    expect(codeOf(realToken(), vendorCtx({ vendorId: VENDOR_ID.toUpperCase() }))).toBe("ok");
  });

  it("accepts a hand-signed token with good fields (the helper is sound)", () => {
    expect(codeOf(signToken(), vendorCtx())).toBe("ok");
  });
});

describe("verifyPaymentToken: each check in order (§7)", () => {
  it("1. malformed: not a Kobo code", () => {
    expect(codeOf("hello", vendorCtx())).toBe("malformed");
    expect(codeOf("KOBO1.@@@", vendorCtx())).toBe("malformed");
    expect(codeOf(makeRequest(), vendorCtx())).toBe("malformed");
    expect(codeOf(makeAllowance(), serverCtx())).toBe("malformed");
    expect(codeOf(123 as unknown as string, serverCtx())).toBe("malformed");
  });

  it("2. bad_allowance_signature: swapped issuer key", () => {
    expect(codeOf(realToken(), vendorCtx({ issuerPublicKey: DEVICE_PUB }))).toBe(
      "bad_allowance_signature",
    );
    expect(codeOf(realToken(), serverCtx({ issuerPublicKey: fill(1, 31) }))).toBe(
      "bad_allowance_signature",
    );
  });

  it("2. bad_allowance_signature: allowance minted with another key", () => {
    const forged = makeAllowance({}, fill(0x09, 32));
    expect(codeOf(signToken({}, forged), serverCtx())).toBe("bad_allowance_signature");
  });

  it("3. bad_token_signature: one byte changed after signing", () => {
    const tampered = signToken({}, undefined, undefined, (body) => {
      const copy = [...body];
      copy[8] = (copy[8] as number) + 1; // createdAt: changes one byte of the CBOR
      return copy;
    });
    expect(codeOf(tampered, vendorCtx())).toBe("bad_token_signature");
  });

  it("3. bad_token_signature: signed by a different device", () => {
    expect(codeOf(signToken({}, undefined, fill(0x07, 32)), serverCtx())).toBe(
      "bad_token_signature",
    );
  });

  it("4. allowance_expired, after 24 hours of slack", () => {
    const token = realToken();
    expect(codeOf(token, vendorCtx({ now: EXPIRES_AT + CLOCK_SLACK_SECONDS }))).toBe("ok");
    expect(codeOf(token, vendorCtx({ now: EXPIRES_AT + CLOCK_SLACK_SECONDS + 1 }))).toBe(
      "allowance_expired",
    );
  });

  it("5. wrong_vendor", () => {
    expect(codeOf(realToken(), vendorCtx({ vendorId: OTHER_VENDOR_ID }))).toBe("wrong_vendor");
    expect(codeOf(realToken(), vendorCtx({ vendorId: undefined }))).toBe("wrong_vendor");
  });

  it("6. wrong_request", () => {
    const other = makeRequest({ requestId: fill(0x22, 8) });
    expect(codeOf(realToken(), vendorCtx({ pendingRequest: other }))).toBe("wrong_request");
    expect(codeOf(realToken(), vendorCtx({ pendingRequest: undefined }))).toBe("wrong_request");
    expect(codeOf(realToken(), vendorCtx({ pendingRequest: "junk" }))).toBe("wrong_request");
  });

  it("7. wrong_amount", () => {
    const sameIdOtherAmount = makeRequest({ amountKobo: 50_000 });
    expect(codeOf(realToken(), vendorCtx({ pendingRequest: sameIdOtherAmount }))).toBe(
      "wrong_amount",
    );
  });

  it("8. over_payment_limit: above the allowance's max or below the minimum", () => {
    const big = signToken({ amountKobo: 200_001, cumulativeKobo: 200_001 });
    const small = signToken({ amountKobo: 4_999, cumulativeKobo: 4_999 });
    expect(codeOf(big, serverCtx())).toBe("over_payment_limit");
    expect(codeOf(small, serverCtx())).toBe("over_payment_limit");
    expect(codeOf(small, vendorCtx({ pendingRequest: rawRequest({ amountKobo: 4_999 }) }))).toBe(
      "over_payment_limit",
    );
  });

  it("9. over_allowance: running total too low or over the allowance", () => {
    expect(codeOf(signToken({ cumulativeKobo: 79_999 }), serverCtx())).toBe("over_allowance");
    expect(codeOf(signToken({ cumulativeKobo: 500_001 }), serverCtx())).toBe("over_allowance");
    expect(codeOf(signToken({ cumulativeKobo: 500_000 }), serverCtx())).toBe("ok");
  });

  it("10. malformed: seq 0", () => {
    expect(codeOf(signToken({ seq: 0 }), vendorCtx())).toBe("malformed");
  });

  it("11. already_used on this phone", () => {
    const seen = new Set([`${"11".repeat(16)}:1`]);
    const hasSeen = (id: string, seq: number) => seen.has(`${id}:${seq}`);
    expect(codeOf(realToken(), vendorCtx({ hasSeen }))).toBe("already_used");
    expect(codeOf(realToken(), vendorCtx({ hasSeen: undefined }))).toBe("ok");
  });

  it("returns the first failure when several apply", () => {
    // Expired, wrong vendor and over the limit: expiry is checked first.
    const token = signToken({ amountKobo: 300_000, cumulativeKobo: 300_000 });
    expect(
      codeOf(
        token,
        vendorCtx({ now: EXPIRES_AT + CLOCK_SLACK_SECONDS + 1, vendorId: OTHER_VENDOR_ID }),
      ),
    ).toBe("allowance_expired");
  });
});

describe("verifyPaymentToken: server mode skips 4 to 7 and 11", () => {
  it("ignores expiry, vendor, request, amount and the seen set", () => {
    const token = realToken();
    const ctx = serverCtx({
      now: EXPIRES_AT + CLOCK_SLACK_SECONDS + 10_000,
      vendorId: OTHER_VENDOR_ID,
      pendingRequest: makeRequest({ requestId: fill(0x22, 8), amountKobo: 50_000 }),
      hasSeen: () => true,
    });
    expect(codeOf(token, ctx)).toBe("ok");
  });

  it("still runs 1 to 3 and 8 to 10", () => {
    expect(codeOf("junk", serverCtx())).toBe("malformed");
    expect(codeOf(realToken(), serverCtx({ issuerPublicKey: DEVICE_PUB }))).toBe(
      "bad_allowance_signature",
    );
    expect(codeOf(signToken({ seq: 0 }), serverCtx())).toBe("malformed");
  });
});
