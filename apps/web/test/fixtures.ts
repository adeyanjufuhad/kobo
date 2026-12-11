// Real engine objects for web tests (TESTING.md §3 keys): issuer 0x01 × 32, device 0x02 × 32.
// Times follow the real clock because the screens read it through nowSeconds().
import {
  createPaymentToken,
  createRequest,
  newPayerState,
  publicKeyFromPrivate,
  signAllowance,
  type AllowanceInput,
  type PayerState,
  type RequestInput,
} from "@kobo/engine";
import type { User } from "../lib/api";

export const fill = (byte: number, n: number) => new Uint8Array(n).fill(byte);

export const ISSUER_KEY = fill(0x01, 32);
export const ISSUER_PUB = publicKeyFromPrivate(ISSUER_KEY);
export const DEVICE_KEY = fill(0x02, 32);
export const DEVICE_PUB = publicKeyFromPrivate(DEVICE_KEY);

export const PAYER_ID = "0190f5a0-0000-7000-8000-000000000001";
export const VENDOR_ID = "0190f5a0-0000-7000-8000-000000000002";
export const OTHER_VENDOR_ID = "0190f5a0-0000-7000-8000-000000000003";

export const now = () => Math.floor(Date.now() / 1000);

export function makeAllowance(over: Partial<AllowanceInput> = {}, key = ISSUER_KEY): string {
  return signAllowance(
    {
      allowanceId: fill(0x11, 16),
      userId: PAYER_ID,
      devicePublicKey: DEVICE_PUB,
      amountKobo: 200_000,
      maxPaymentKobo: 200_000,
      issuedAt: now() - 60,
      expiresAt: now() + 86_400,
      ...over,
    },
    key,
  );
}

export function makeState(over: Partial<AllowanceInput> = {}, key = ISSUER_KEY): PayerState {
  return newPayerState(makeAllowance(over, key));
}

let requestByte = 0x20;
export function makeRequest(over: Partial<RequestInput> = {}): string {
  requestByte += 1;
  return createRequest({
    vendorId: VENDOR_ID,
    vendorName: "Mama Tolu",
    amountKobo: 80_000,
    requestId: fill(requestByte, 8),
    now: now(),
    ...over,
  });
}

/** A payment token for `request`, signed by the payer's device. */
export function pay(request: string, state = makeState(), key = DEVICE_KEY) {
  const r = createPaymentToken(state, request, key, now());
  if (!r.ok) throw new Error(`fixture payment failed: ${r.error}`);
  return r;
}

export function user(over: Partial<User> = {}): User {
  return {
    id: PAYER_ID,
    name: "Tolu Adebayo",
    phone: "08031234567",
    role: "student",
    businessName: null,
    frozen: false,
    telegramLinked: false,
    ...over,
  };
}
