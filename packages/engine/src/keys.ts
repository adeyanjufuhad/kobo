import { ed25519 } from "@noble/curves/ed25519.js";
import { PRIVATE_KEY_BYTES, PUBLIC_KEY_BYTES, SIGNATURE_BYTES } from "./constants";
import { EngineError } from "./errors";

export type Random = (n: number) => Uint8Array;

// ENG-2: randomness is injected. The default reaches for the platform's crypto only
// when the caller didn't pass one, and never inside signing.
const platformRandom: Random = (n) => {
  const c = (globalThis as { crypto?: { getRandomValues<T extends Uint8Array>(a: T): T } }).crypto;
  if (!c) throw new EngineError("invalid_input", "no crypto.getRandomValues; pass random");
  return c.getRandomValues(new Uint8Array(n));
};

export function generateKeyPair(random: Random = platformRandom): {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
} {
  const privateKey = random(PRIVATE_KEY_BYTES);
  if (privateKey.length !== PRIVATE_KEY_BYTES) {
    throw new EngineError("invalid_input", "random returned the wrong number of bytes");
  }
  return { privateKey, publicKey: publicKeyFromPrivate(privateKey) };
}

export function publicKeyFromPrivate(privateKey: Uint8Array): Uint8Array {
  assertLength(privateKey, PRIVATE_KEY_BYTES, "private key");
  return ed25519.getPublicKey(privateKey);
}

export function sign(message: Uint8Array, privateKey: Uint8Array): Uint8Array {
  assertLength(privateKey, PRIVATE_KEY_BYTES, "private key");
  return ed25519.sign(message, privateKey);
}

/** Strict RFC 8032 verify. Never throws: a malformed key or signature is just "not valid". */
export function verifySignature(
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
): boolean {
  if (signature.length !== SIGNATURE_BYTES || publicKey.length !== PUBLIC_KEY_BYTES) return false;
  try {
    return ed25519.verify(signature, message, publicKey, { zip215: false });
  } catch {
    return false;
  }
}

function assertLength(b: Uint8Array, n: number, what: string): void {
  if (!(b instanceof Uint8Array) || b.length !== n) {
    throw new EngineError("invalid_input", `${what} must be ${n} bytes`);
  }
}
