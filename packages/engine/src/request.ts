// §5.2 Request (vendor → payer, offline QR). Unsigned.
// request = [1, "R", vendorId, vendorName, requestId, amountKobo, createdAt]
// vendorId travels as its 16 uuid bytes.
import { decodeMessage, encodeMessage } from "./codec";
import {
  MAX_PAYMENT_KOBO,
  MAX_VENDOR_NAME,
  MIN_PAYMENT_KOBO,
  PROTOCOL_VERSION,
  REQUEST_ID_BYTES,
} from "./constants";
import { EngineError } from "./errors";
import { isUuid, uuidToBytes } from "./bytes";
import { array, bytes, charLength, isUint, literal, text, uint, uuid } from "./shape";
import type { Request } from "./types";

export interface RequestInput {
  vendorId: string;
  vendorName: string;
  amountKobo: number;
  requestId: Uint8Array;
  /** Unix seconds, from the vendor's clock. */
  now: number;
}

export function createRequest(input: RequestInput): string {
  const bad = (why: string) => new EngineError("invalid_input", why);
  if (!isUuid(input.vendorId)) throw bad("vendorId must be a uuid");
  if (typeof input.vendorName !== "string") throw bad("vendorName must be text");
  if (!(input.requestId instanceof Uint8Array) || input.requestId.length !== REQUEST_ID_BYTES)
    throw bad(`requestId must be ${REQUEST_ID_BYTES} bytes`);
  if (
    !isUint(input.amountKobo) ||
    input.amountKobo < MIN_PAYMENT_KOBO ||
    input.amountKobo > MAX_PAYMENT_KOBO
  )
    throw bad(`amountKobo must be ${MIN_PAYMENT_KOBO}..${MAX_PAYMENT_KOBO}`);
  if (!isUint(input.now)) throw bad("now must be unix seconds");

  const vendorName = [...input.vendorName.trim()].slice(0, MAX_VENDOR_NAME).join("").trim();
  return encodeMessage([
    PROTOCOL_VERSION,
    "R",
    uuidToBytes(input.vendorId),
    vendorName,
    input.requestId,
    input.amountKobo,
    input.now,
  ]);
}

/** Shape and types only. Amount limits are the payer's checks (§6). Throws EngineError("malformed"). */
export function decodeRequest(textForm: string): Request {
  const r = array(decodeMessage(textForm), 7, "request");
  literal(r[0], PROTOCOL_VERSION, "version");
  literal(r[1], "R", "request type");
  const vendorName = text(r[3], "vendorName");
  if (charLength(vendorName) > MAX_VENDOR_NAME) {
    throw new EngineError("malformed", "vendorName too long");
  }
  return {
    vendorId: uuid(r[2], "vendorId"),
    vendorName,
    requestId: bytes(r[4], REQUEST_ID_BYTES, "requestId"),
    amountKobo: uint(r[5], "amountKobo"),
    createdAt: uint(r[6], "createdAt"),
  };
}
