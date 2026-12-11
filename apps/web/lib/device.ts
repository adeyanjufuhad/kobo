// This phone's signing key (OFFLINE_PROTOCOL.md §3) and small helpers around the engine.
// Browser-only (WEB-3).
import { fromHex, generateKeyPair, toHex } from "@kobo/engine";
import { api } from "./api";
import * as store from "./store";

/** Unix seconds from this phone's clock. The engine never reads the clock itself (ENG-2). */
export const nowSeconds = (): number => Math.floor(Date.now() / 1000);

export const randomBytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));

/** The issuer's public key, built into the app so vendors can check payments offline. */
export async function issuerPublicKey(): Promise<Uint8Array> {
  if (process.env.NEXT_PUBLIC_MOCK_API === "1") {
    return (await import("./mock-api")).MOCK_ISSUER_PUBLIC_KEY;
  }
  return fromHex(process.env.NEXT_PUBLIC_ISSUER_PUBLIC_KEY ?? "");
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Safari\//.test(ua)
        ? "Safari"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : "Browser";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iPhone"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS/.test(ua)
          ? "Mac"
          : "this device";
  return `${browser} on ${os}`;
}

/**
 * S3: make this phone's key once and register it. Safe to call again; it returns the saved
 * device when there is one. Throws ApiError("network") when offline.
 */
export async function ensureDevice(userId: string): Promise<store.DeviceRecord> {
  const existing = await store.getDevice();
  if (existing && existing.userId === userId) return existing;
  const { privateKey, publicKey } = generateKeyPair(randomBytes);
  const { deviceId } = await api.registerDevice({
    devicePublicKey: toHex(publicKey),
    label: deviceLabel(),
  });
  const record = { deviceId, userId, privateKey, publicKey };
  await store.setDevice(record);
  return record;
}
