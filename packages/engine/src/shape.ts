// Field checks shared by the decoders. Each throws EngineError("malformed").
import { bytesToUuid } from "./bytes";
import { UUID_BYTES } from "./constants";
import { EngineError } from "./errors";

/** A uuid sent as 16 bytes, read back as its lowercase text form. */
export function uuid(v: unknown, what: string): string {
  return bytesToUuid(bytes(v, UUID_BYTES, what));
}

export function isUint(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

export function uint(v: unknown, what: string): number {
  if (!isUint(v)) throw new EngineError("malformed", `${what} must be an unsigned integer`);
  return v;
}

export function text(v: unknown, what: string): string {
  if (typeof v !== "string") throw new EngineError("malformed", `${what} must be text`);
  return v;
}

export function bytes(v: unknown, length: number, what: string): Uint8Array {
  if (!(v instanceof Uint8Array) || v.length !== length) {
    throw new EngineError("malformed", `${what} must be ${length} bytes`);
  }
  // cbor-x may hand back a Buffer view into the input; keep a plain copy.
  return new Uint8Array(v);
}

export function array(v: unknown, length: number, what: string): unknown[] {
  if (!Array.isArray(v) || v.length !== length) {
    throw new EngineError("malformed", `${what} must be an array of ${length}`);
  }
  return v;
}

export function literal(v: unknown, expected: unknown, what: string): void {
  if (v !== expected) throw new EngineError("malformed", `${what} must be ${String(expected)}`);
}

/** Length in characters (code points), so emoji and accents count once. */
export function charLength(s: string): number {
  return [...s].length;
}
