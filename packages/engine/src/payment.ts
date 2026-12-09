// §6 The payer's phone.
import { decodeAllowance } from "./allowance";
import { toHex, uuidToBytes } from "./bytes";
import { cbor, encodeMessage } from "./codec";
import { MIN_PAYMENT_KOBO, PROTOCOL_VERSION } from "./constants";
import { sign } from "./keys";
import { decodeRequest } from "./request";
import type { PayError, PayerState, Request } from "./types";

export function newPayerState(allowanceText: string): PayerState {
  const a = decodeAllowance(allowanceText);
  return {
    allowance: allowanceText,
    allowanceId: toHex(a.allowanceId),
    amountKobo: a.amountKobo,
    maxPaymentKobo: a.maxPaymentKobo,
    expiresAt: a.expiresAt,
    nextSeq: 1,
    cumulativeKobo: 0,
    usedRequestIds: [],
    spentLog: [],
    syncedSeqs: [],
    closed: false,
  };
}

/**
 * Make and sign the next payment token. Never mutates `state`: on success the caller must
 * save the returned state before showing the token (WEB-5).
 */
export function createPaymentToken(
  state: PayerState,
  requestText: string,
  devicePrivateKey: Uint8Array,
  now: number,
): { ok: true; token: string; state: PayerState } | { ok: false; error: PayError } {
  let request: Request;
  try {
    request = decodeRequest(requestText);
  } catch {
    return { ok: false, error: "bad_request" };
  }
  const requestIdHex = toHex(request.requestId);
  const amount = request.amountKobo;

  if (state.closed) return { ok: false, error: "allowance_closed" };
  if (now > state.expiresAt) return { ok: false, error: "allowance_expired" };
  if (amount > state.maxPaymentKobo) return { ok: false, error: "over_payment_limit" };
  if (amount < MIN_PAYMENT_KOBO) return { ok: false, error: "under_payment_minimum" };
  if (state.cumulativeKobo + amount > state.amountKobo) {
    return { ok: false, error: "not_enough_offline_money" };
  }
  if (state.usedRequestIds.includes(requestIdHex)) {
    return { ok: false, error: "already_paid_this_request" };
  }

  const seq = state.nextSeq;
  const cumulativeKobo = state.cumulativeKobo + amount;
  const body = [
    PROTOCOL_VERSION,
    "P",
    decodeAllowance(state.allowance).message, // nested array, not text
    seq,
    amount,
    cumulativeKobo,
    uuidToBytes(request.vendorId),
    request.requestId,
    now,
  ];
  const token = encodeMessage([body, sign(cbor(body), devicePrivateKey)]);

  return {
    ok: true,
    token,
    state: {
      ...state,
      nextSeq: seq + 1,
      cumulativeKobo,
      usedRequestIds: [...state.usedRequestIds, requestIdHex],
      spentLog: [...state.spentLog, token],
      syncedSeqs: [...state.syncedSeqs],
    },
  };
}
