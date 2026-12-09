// Engine fixtures (TESTING.md §3): issuer key 0x01 × 32, device key 0x02 × 32, fixed times.
import { uuidToBytes } from "../src/bytes";
import { cbor, encodeMessage } from "../src/codec";
import { sign } from "../src/keys";
import {
  PROTOCOL_VERSION,
  ALLOWANCE_TTL_SECONDS,
  createRequest,
  decodeAllowance,
  newPayerState,
  publicKeyFromPrivate,
  signAllowance,
  type AllowanceInput,
  type RequestInput,
} from "../src/index";

export const fill = (byte: number, n: number) => new Uint8Array(n).fill(byte);

export const ISSUER_KEY = fill(0x01, 32);
export const ISSUER_PUB = publicKeyFromPrivate(ISSUER_KEY);
export const DEVICE_KEY = fill(0x02, 32);
export const DEVICE_PUB = publicKeyFromPrivate(DEVICE_KEY);

export const PAYER_ID = "0190f5a0-0000-7000-8000-000000000001";
export const VENDOR_ID = "0190f5a0-0000-7000-8000-000000000002";
export const OTHER_VENDOR_ID = "0190f5a0-0000-7000-8000-000000000003";

export const ISSUED_AT = 1_765_000_000;
export const EXPIRES_AT = ISSUED_AT + ALLOWANCE_TTL_SECONDS;
export const NOW = ISSUED_AT + 3_600;

export function allowanceInput(over: Partial<AllowanceInput> = {}): AllowanceInput {
  return {
    allowanceId: fill(0x11, 16),
    userId: PAYER_ID,
    devicePublicKey: DEVICE_PUB,
    amountKobo: 500_000,
    maxPaymentKobo: 200_000,
    issuedAt: ISSUED_AT,
    expiresAt: EXPIRES_AT,
    ...over,
  };
}

export function makeAllowance(over: Partial<AllowanceInput> = {}, key = ISSUER_KEY): string {
  return signAllowance(allowanceInput(over), key);
}

export function makeRequest(over: Partial<RequestInput> = {}): string {
  return createRequest({
    vendorId: VENDOR_ID,
    vendorName: "Mama Tolu",
    amountKobo: 80_000,
    requestId: fill(0x21, 8),
    now: NOW,
    ...over,
  });
}

/** A request built by hand, skipping createRequest's checks, as a modified vendor app could. */
export function rawRequest(over: { amountKobo?: number; requestId?: Uint8Array } = {}): string {
  return encodeMessage([
    PROTOCOL_VERSION,
    "R",
    uuidToBytes(VENDOR_ID),
    "Mama Tolu",
    over.requestId ?? fill(0x21, 8),
    over.amountKobo ?? 80_000,
    NOW,
  ]);
}

export interface TokenFields {
  seq: number;
  amountKobo: number;
  cumulativeKobo: number;
  vendorId: string;
  requestId: Uint8Array;
  createdAt: number;
}

export const tokenFields = (over: Partial<TokenFields> = {}): TokenFields => ({
  seq: 1,
  amountKobo: 80_000,
  cumulativeKobo: 80_000,
  vendorId: VENDOR_ID,
  requestId: fill(0x21, 8),
  createdAt: NOW + 60,
  ...over,
});

/** A token signed by hand with any fields, as a modified payer app could make. */
export function signToken(
  over: Partial<TokenFields> = {},
  allowance = makeAllowance(),
  deviceKey = DEVICE_KEY,
  tamper?: (body: unknown[]) => unknown[],
): string {
  const f = tokenFields(over);
  const body = [
    PROTOCOL_VERSION,
    "P",
    decodeAllowance(allowance).message,
    f.seq,
    f.amountKobo,
    f.cumulativeKobo,
    uuidToBytes(f.vendorId),
    f.requestId,
    f.createdAt,
  ];
  const signature = sign(cbor(body), deviceKey);
  return encodeMessage([tamper ? tamper(body) : body, signature]);
}

export function freshState(over: Partial<AllowanceInput> = {}) {
  return newPayerState(makeAllowance(over));
}

/** Recursively freeze, so any mutation throws in strict mode. */
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}
