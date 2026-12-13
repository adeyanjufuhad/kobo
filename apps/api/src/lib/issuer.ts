// The issuer key pair (SECURITY.md §3). ISSUER_PRIVATE_KEY signs allowances; its public half
// checks every token at settlement and is served by GET /v1/issuer-key. Loaded once.
import { fromHex, publicKeyFromPrivate, toHex } from "@kobo/engine";
import { ApiError } from "./errors";
import { env } from "./env";

let cached: { hex: string; privateKey: Uint8Array; publicKey: Uint8Array } | undefined;

function load(): { privateKey: Uint8Array; publicKey: Uint8Array } {
  const hex = (process.env.ISSUER_PRIVATE_KEY || env.ISSUER_PRIVATE_KEY || "").trim().toLowerCase();
  if (cached?.hex === hex) return cached;
  if (!/^[0-9a-f]{64}$/.test(hex)) {
    console.error("[issuer] ISSUER_PRIVATE_KEY is missing or not 64 hex characters");
    throw new ApiError("unavailable", 503);
  }
  const privateKey = fromHex(hex);
  cached = { hex, privateKey, publicKey: publicKeyFromPrivate(privateKey) };
  return cached;
}

export function issuerPrivateKey(): Uint8Array {
  return load().privateKey;
}

export function issuerPublicKey(): Uint8Array {
  return load().publicKey;
}

export function issuerPublicKeyHex(): string {
  return toHex(load().publicKey);
}
