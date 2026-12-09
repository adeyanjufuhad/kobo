import { describe, expect, it } from "vitest";
import {
  bytesToUuid,
  concat,
  fromBase64Url,
  fromHex,
  toBase64Url,
  toHex,
  uuidToBytes,
} from "../src/bytes";
import { cbor, decodeMessage, encodeMessage, EngineError } from "../src/codec";
import { PREFIX } from "../src/constants";

const malformed = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(EngineError);
    expect((e as EngineError).code).toBe("malformed");
    return;
  }
  throw new Error("expected EngineError(malformed)");
};

const textOf = (bytes: Uint8Array) => PREFIX + toBase64Url(bytes);

describe("cbor", () => {
  it("encodes arrays, ints, text and bytes exactly (ENG-3)", () => {
    expect(toHex(cbor([1, "A", new Uint8Array([0xde, 0xad])]))).toBe("8301614142dead");
  });
});

describe("bytes", () => {
  it("round trips hex", () => {
    expect(toHex(fromHex("00ff10Ab"))).toBe("00ff10ab");
    malformed(() => fromHex("abc"));
    malformed(() => fromHex("zz"));
  });

  it("round trips base64url for every length, without padding", () => {
    for (let n = 0; n < 10; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 250) & 0xff);
      const s = toBase64Url(b);
      expect(s).not.toMatch(/[=+/]/);
      expect(toHex(fromBase64Url(s))).toBe(toHex(b));
    }
    expect(toBase64Url(new Uint8Array([0xfb, 0xff]))).toBe("-_8");
  });

  it("rejects bad base64url", () => {
    malformed(() => fromBase64Url("abcde"));
    malformed(() => fromBase64Url("ab+/"));
    malformed(() => fromBase64Url("ab=="));
    malformed(() => fromBase64Url("AB")); // leftover bits not zero
  });

  it("concatenates", () => {
    expect(toHex(concat(fromHex("01"), new Uint8Array(), fromHex("0203")))).toBe("010203");
  });

  it("round trips uuids", () => {
    const id = "0190F5A0-0000-7000-8000-00000000000A";
    expect(bytesToUuid(uuidToBytes(id))).toBe(id.toLowerCase());
    expect(() => uuidToBytes("not-a-uuid")).toThrow(EngineError);
  });
});

describe("encodeMessage / decodeMessage", () => {
  it("round trips a message", () => {
    const text = encodeMessage([1, "R", "x"]);
    expect(text.startsWith("KOBO1.")).toBe(true);
    expect(decodeMessage(text)).toEqual([1, "R", "x"]);
  });

  it("accepts the version inside a signed [body, sig] message", () => {
    const text = encodeMessage([[1, "A"], new Uint8Array(2)]);
    expect(decodeMessage(text)[0]).toEqual([1, "A"]);
  });

  it("rejects a wrong prefix", () => {
    malformed(() => decodeMessage("KOBO2." + encodeMessage([1]).slice(6)));
    malformed(() => decodeMessage(""));
  });

  it("rejects bad base64url", () => {
    malformed(() => decodeMessage("KOBO1.***"));
  });

  it("rejects a CBOR map instead of an array", () => {
    malformed(() => decodeMessage(textOf(fromHex("a10102")))); // {1: 2}
  });

  it("rejects version 2", () => {
    malformed(() => decodeMessage(encodeMessage([2, "R"])));
    malformed(() => decodeMessage(encodeMessage([[2, "A"], new Uint8Array(2)])));
  });

  it("rejects an empty array and non-arrays", () => {
    malformed(() => decodeMessage(encodeMessage([])));
    malformed(() => decodeMessage(textOf(fromHex("01"))));
  });

  it("rejects non-canonical CBOR", () => {
    malformed(() => decodeMessage(textOf(fromHex("82180101")))); // 1 written in two bytes
    malformed(() => decodeMessage(textOf(fromHex("820101ff")))); // trailing byte
    malformed(() => decodeMessage(textOf(fromHex("82f93c0001")))); // 1.0 as a half float
  });

  it("rejects bytes that aren't CBOR at all", () => {
    malformed(() => decodeMessage(textOf(fromHex("9f"))));
  });
});
