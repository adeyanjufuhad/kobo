// Byte helpers with no Buffer (ENG-1), so they behave the same in the browser and Node.
import { EngineError } from "./errors";

const HEX = "0123456789abcdef";

export function toHex(b: Uint8Array): string {
  let out = "";
  for (const byte of b) out += HEX[byte >> 4]! + HEX[byte & 15]!;
  return out;
}

export function fromHex(s: string): Uint8Array {
  if (s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) {
    throw new EngineError("malformed", "not a hex string");
  }
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_INDEX = new Map([...B64].map((c, i) => [c, i]));

/** base64url, RFC 4648 §5, no padding. */
export function toBase64Url(b: Uint8Array): string {
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    const chars = i + 2 < b.length ? 4 : i + 1 < b.length ? 3 : 2;
    for (let j = 0; j < chars; j++) out += B64[(n >> (18 - 6 * j)) & 63]!;
  }
  return out;
}

/** Strict base64url decode: no padding, no other alphabet, no leftover bits. */
export function fromBase64Url(s: string): Uint8Array {
  if (s.length % 4 === 1) throw new EngineError("malformed", "bad base64url length");
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let pos = 0;
  for (const c of s) {
    const v = B64_INDEX.get(c);
    if (v === undefined) throw new EngineError("malformed", "bad base64url character");
    value = (value << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[pos++] = (value >> bits) & 0xff;
    }
  }
  // Leftover bits must be zero, so every byte string has exactly one text form.
  if ((value & ((1 << bits) - 1)) !== 0) {
    throw new EngineError("malformed", "non-canonical base64url");
  }
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(s: unknown): s is string {
  return typeof s === "string" && UUID.test(s);
}

/** "0190f5a0-…" → 16 bytes. Throws EngineError("invalid_input") for anything else. */
export function uuidToBytes(s: string): Uint8Array {
  if (!isUuid(s)) throw new EngineError("invalid_input", "not a uuid");
  return fromHex(s.replace(/-/g, ""));
}

/** 16 bytes → lowercase "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx". */
export function bytesToUuid(b: Uint8Array): string {
  const h = toHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
