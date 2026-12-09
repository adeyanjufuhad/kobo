// §5.3 Payment token: decoding only (no signature checks).
// body = [1, "P", allowance, seq, amountKobo, cumulativeKobo, vendorId, requestId, createdAt]
// token = [body, deviceSignature]
// vendorId travels as its 16 uuid bytes.
import { allowanceFromArray } from "./allowance";
import { cbor, decodeMessage } from "./codec";
import { PROTOCOL_VERSION, REQUEST_ID_BYTES, SIGNATURE_BYTES } from "./constants";
import { array, bytes, literal, uint, uuid } from "./shape";
import type { PaymentToken } from "./types";

/** Throws EngineError("malformed"). */
export function decodeToken(textForm: string): PaymentToken {
  const [rawBody, rawSig] = array(decodeMessage(textForm), 2, "token");
  const body = array(rawBody, 9, "token body");
  literal(body[0], PROTOCOL_VERSION, "version");
  literal(body[1], "P", "token type");
  return {
    allowance: allowanceFromArray(body[2]),
    seq: uint(body[3], "seq"),
    amountKobo: uint(body[4], "amountKobo"),
    cumulativeKobo: uint(body[5], "cumulativeKobo"),
    vendorId: uuid(body[6], "vendorId"),
    requestId: bytes(body[7], REQUEST_ID_BYTES, "requestId"),
    createdAt: uint(body[8], "createdAt"),
    deviceSignature: bytes(rawSig, SIGNATURE_BYTES, "device signature"),
    raw: cbor(body),
    text: textForm,
  };
}
