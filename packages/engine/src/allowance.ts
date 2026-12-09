// §5.1 Allowance (server → payer, online).
// userId travels as its 16 uuid bytes.
// body = [1, "A", allowanceId, userId, devicePublicKey, amountKobo, maxPaymentKobo, issuedAt, expiresAt]
// allowance = [body, issuerSignature]
import { cbor, decodeMessage, encodeMessage } from "./codec";
import {
  ALLOWANCE_ID_BYTES,
  MAX_ALLOWANCE_KOBO,
  MAX_PAYMENT_KOBO,
  PROTOCOL_VERSION,
  PUBLIC_KEY_BYTES,
  SIGNATURE_BYTES,
} from "./constants";
import { EngineError } from "./errors";
import { sign } from "./keys";
import { isUuid, uuidToBytes } from "./bytes";
import { array, bytes, isUint, literal, uint, uuid } from "./shape";
import type { Allowance } from "./types";

export interface AllowanceInput {
  allowanceId: Uint8Array;
  userId: string;
  devicePublicKey: Uint8Array;
  amountKobo: number;
  maxPaymentKobo: number;
  issuedAt: number;
  expiresAt: number;
}

export function signAllowance(input: AllowanceInput, issuerPrivateKey: Uint8Array): string {
  const bad = (why: string) => new EngineError("invalid_input", why);
  if (!(input.allowanceId instanceof Uint8Array) || input.allowanceId.length !== ALLOWANCE_ID_BYTES)
    throw bad(`allowanceId must be ${ALLOWANCE_ID_BYTES} bytes`);
  if (
    !(input.devicePublicKey instanceof Uint8Array) ||
    input.devicePublicKey.length !== PUBLIC_KEY_BYTES
  )
    throw bad(`devicePublicKey must be ${PUBLIC_KEY_BYTES} bytes`);
  if (!isUuid(input.userId)) throw bad("userId must be a uuid");
  for (const k of ["amountKobo", "maxPaymentKobo", "issuedAt", "expiresAt"] as const) {
    if (!isUint(input[k])) throw bad(`${k} must be an unsigned integer`);
  }
  if (input.amountKobo === 0 || input.amountKobo > MAX_ALLOWANCE_KOBO)
    throw bad(`amountKobo must be 1..${MAX_ALLOWANCE_KOBO}`);
  if (input.maxPaymentKobo === 0 || input.maxPaymentKobo > MAX_PAYMENT_KOBO)
    throw bad(`maxPaymentKobo must be 1..${MAX_PAYMENT_KOBO}`);
  if (input.expiresAt <= input.issuedAt) throw bad("expiresAt must be after issuedAt");

  const body = [
    PROTOCOL_VERSION,
    "A",
    input.allowanceId,
    uuidToBytes(input.userId),
    input.devicePublicKey,
    input.amountKobo,
    input.maxPaymentKobo,
    input.issuedAt,
    input.expiresAt,
  ];
  return encodeMessage([body, sign(cbor(body), issuerPrivateKey)]);
}

/** Shape and types only; no signature check (that's verify's job). Throws EngineError("malformed"). */
export function decodeAllowance(textForm: string): Allowance {
  return allowanceFromArray(decodeMessage(textForm), textForm);
}

/** Read an allowance from its decoded `[body, signature]` array (also used inside tokens). */
export function allowanceFromArray(value: unknown, textForm?: string): Allowance {
  const [rawBody, rawSig] = array(value, 2, "allowance");
  const body = array(rawBody, 9, "allowance body");
  literal(body[0], PROTOCOL_VERSION, "version");
  literal(body[1], "A", "allowance type");
  const allowanceId = bytes(body[2], ALLOWANCE_ID_BYTES, "allowanceId");
  const userId = uuid(body[3], "userId");
  const devicePublicKey = bytes(body[4], PUBLIC_KEY_BYTES, "devicePublicKey");
  const amountKobo = uint(body[5], "amountKobo");
  const maxPaymentKobo = uint(body[6], "maxPaymentKobo");
  const issuedAt = uint(body[7], "issuedAt");
  const expiresAt = uint(body[8], "expiresAt");
  const issuerSignature = bytes(rawSig, SIGNATURE_BYTES, "issuer signature");
  const message: [unknown[], Uint8Array] = [body, issuerSignature];
  return {
    allowanceId,
    userId,
    devicePublicKey,
    amountKobo,
    maxPaymentKobo,
    issuedAt,
    expiresAt,
    issuerSignature,
    message,
    raw: cbor(body),
    text: textForm ?? encodeMessage(message),
  };
}
