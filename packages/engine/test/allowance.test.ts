import { describe, expect, it } from "vitest";
import {
  createRequest,
  decodeAllowance,
  decodeRequest,
  EngineError,
  generateKeyPair,
  MAX_ALLOWANCE_KOBO,
  MAX_PAYMENT_KOBO,
  MIN_PAYMENT_KOBO,
  publicKeyFromPrivate,
  toHex,
} from "../src/index";
import { encodeMessage } from "../src/codec";
import {
  allowanceInput,
  DEVICE_PUB,
  EXPIRES_AT,
  fill,
  ISSUED_AT,
  makeAllowance,
  makeRequest,
  NOW,
  PAYER_ID,
  VENDOR_ID,
} from "./fixtures";

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(EngineError);
    return (e as EngineError).code;
  }
  throw new Error("expected EngineError");
};

describe("keys", () => {
  it("generates a pair from the injected random function", () => {
    const pair = generateKeyPair((n) => fill(0x02, n));
    expect(toHex(pair.privateKey)).toBe("02".repeat(32));
    expect(toHex(pair.publicKey)).toBe(toHex(DEVICE_PUB));
  });

  it("defaults to the platform's crypto", () => {
    const a = generateKeyPair();
    const b = generateKeyPair();
    expect(a.privateKey).toHaveLength(32);
    expect(toHex(a.privateKey)).not.toBe(toHex(b.privateKey));
    expect(toHex(publicKeyFromPrivate(a.privateKey))).toBe(toHex(a.publicKey));
  });

  it("refuses wrong key and random lengths", () => {
    expect(code(() => publicKeyFromPrivate(fill(1, 31)))).toBe("invalid_input");
    expect(code(() => generateKeyPair((n) => fill(1, n - 1)))).toBe("invalid_input");
  });
});

describe("allowance", () => {
  it("round trips", () => {
    const a = decodeAllowance(makeAllowance());
    expect(toHex(a.allowanceId)).toBe("11".repeat(16));
    expect(a.userId).toBe(PAYER_ID);
    expect(toHex(a.devicePublicKey)).toBe(toHex(DEVICE_PUB));
    expect(a.amountKobo).toBe(500_000);
    expect(a.maxPaymentKobo).toBe(200_000);
    expect(a.issuedAt).toBe(ISSUED_AT);
    expect(a.expiresAt).toBe(EXPIRES_AT);
    expect(a.issuerSignature).toHaveLength(64);
    expect(a.raw.length).toBeGreaterThan(0);
  });

  it("is deterministic", () => {
    expect(makeAllowance()).toBe(makeAllowance());
  });

  it("throws when the amount is over the max", () => {
    expect(code(() => makeAllowance({ amountKobo: MAX_ALLOWANCE_KOBO + 1 }))).toBe("invalid_input");
    expect(code(() => makeAllowance({ maxPaymentKobo: MAX_PAYMENT_KOBO + 1 }))).toBe(
      "invalid_input",
    );
    expect(code(() => makeAllowance({ amountKobo: 0 }))).toBe("invalid_input");
    expect(code(() => makeAllowance({ amountKobo: 1.5 }))).toBe("invalid_input");
  });

  it("throws when an id has the wrong length", () => {
    expect(code(() => makeAllowance({ allowanceId: fill(0x11, 15) }))).toBe("invalid_input");
    expect(code(() => makeAllowance({ devicePublicKey: fill(0x11, 33) }))).toBe("invalid_input");
    expect(code(() => makeAllowance({ userId: "payer-1" }))).toBe("invalid_input");
  });

  it("throws when it expires before it's issued", () => {
    expect(code(() => makeAllowance({ expiresAt: ISSUED_AT }))).toBe("invalid_input");
  });

  it("refuses a request or junk as an allowance", () => {
    expect(code(() => decodeAllowance(makeRequest()))).toBe("malformed");
    const input = allowanceInput();
    const wrongType = encodeMessage([[1, "X", input.allowanceId], fill(0, 64)]);
    expect(code(() => decodeAllowance(wrongType))).toBe("malformed");
  });
});

describe("request", () => {
  it("round trips", () => {
    const r = decodeRequest(makeRequest());
    expect(r).toEqual({
      vendorId: VENDOR_ID,
      vendorName: "Mama Tolu",
      requestId: fill(0x21, 8),
      amountKobo: 80_000,
      createdAt: NOW,
    });
  });

  it("trims the vendor name to 40 characters", () => {
    const long = "  " + "Ọ".repeat(45) + "  ";
    const r = decodeRequest(makeRequest({ vendorName: long }));
    expect([...r.vendorName]).toHaveLength(40);
  });

  it("refuses amounts outside min and max", () => {
    expect(code(() => makeRequest({ amountKobo: MIN_PAYMENT_KOBO - 1 }))).toBe("invalid_input");
    expect(code(() => makeRequest({ amountKobo: MAX_PAYMENT_KOBO + 1 }))).toBe("invalid_input");
  });

  it("refuses bad ids and times", () => {
    expect(code(() => makeRequest({ requestId: fill(1, 7) }))).toBe("invalid_input");
    expect(code(() => makeRequest({ vendorId: "vendor" }))).toBe("invalid_input");
    expect(code(() => makeRequest({ now: -1 }))).toBe("invalid_input");
    expect(
      code(() =>
        createRequest({
          vendorId: VENDOR_ID,
          vendorName: 5 as unknown as string,
          amountKobo: 80_000,
          requestId: fill(1, 8),
          now: NOW,
        }),
      ),
    ).toBe("invalid_input");
  });

  it("refuses a name longer than 40 characters when decoding", () => {
    const tooLong = encodeMessage([1, "R", fill(1, 16), "x".repeat(41), fill(1, 8), 80_000, NOW]);
    expect(code(() => decodeRequest(tooLong))).toBe("malformed");
  });

  it("refuses an allowance as a request", () => {
    expect(code(() => decodeRequest(makeAllowance()))).toBe("malformed");
  });
});
