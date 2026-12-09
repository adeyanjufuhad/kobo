// Text form of every message: PREFIX + base64url(cbor(array)) (OFFLINE_PROTOCOL.md §4).
import { Decoder, Encoder } from "cbor-x";
import { bytesEqual, fromBase64Url, toBase64Url } from "./bytes";
import { PREFIX, PROTOCOL_VERSION } from "./constants";
import { EngineError } from "./errors";

export { EngineError } from "./errors";

// Positional arrays only (ENG-3); Uint8Array as plain CBOR byte strings (major type 2).
const encoder = new Encoder({ useRecords: false, tagUint8Array: false, mapsAsObjects: false });
const decoder = new Decoder({ useRecords: false, mapsAsObjects: false });

/** CBOR bytes of a value, copied out of cbor-x's shared buffer. */
export function cbor(value: unknown): Uint8Array {
  return new Uint8Array(encoder.encode(value));
}

/**
 * Decode CBOR and insist it is the one canonical encoding of what it decodes to.
 * That rejects trailing bytes, non-minimal integers, floats posing as integers and
 * maps, and it means equal messages always have equal text (compareTokens relies on it).
 */
export function decodeCbor(bytes: Uint8Array): unknown {
  let value: unknown;
  try {
    value = decoder.decode(bytes);
  } catch {
    throw new EngineError("malformed", "not CBOR");
  }
  let again: Uint8Array;
  try {
    again = cbor(value);
  } catch {
    throw new EngineError("malformed", "not re-encodable");
  }
  if (!bytesEqual(again, bytes)) throw new EngineError("malformed", "non-canonical CBOR");
  return value;
}

export function encodeMessage(arr: unknown[]): string {
  return PREFIX + toBase64Url(cbor(arr));
}

/**
 * Decode "KOBO1.…" to its array. The version must lead: either the array's first element
 * (a request) or the first element of its body (`[body, signature]` for allowances and tokens).
 */
export function decodeMessage(text: string): unknown[] {
  if (typeof text !== "string" || !text.startsWith(PREFIX)) {
    throw new EngineError("malformed", "missing KOBO1. prefix");
  }
  const value = decodeCbor(fromBase64Url(text.slice(PREFIX.length)));
  if (!Array.isArray(value) || value.length === 0) {
    throw new EngineError("malformed", "not an array");
  }
  const head: unknown = Array.isArray(value[0]) ? value[0][0] : value[0];
  if (head !== PROTOCOL_VERSION) throw new EngineError("malformed", "unknown version");
  return value;
}
