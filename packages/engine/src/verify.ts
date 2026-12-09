// §7 Checking a payment token, on the vendor's phone and on the server.
import { bytesEqual, toHex } from "./bytes";
import { CLOCK_SLACK_SECONDS, MIN_PAYMENT_KOBO } from "./constants";
import { verifySignature } from "./keys";
import { decodeRequest } from "./request";
import { decodeToken } from "./token";
import type { Payment, PaymentToken, VerifyContext, VerifyError } from "./types";

/** Runs the checks of §7 in order and returns the first failure. Never throws. */
export function verifyPaymentToken(
  token: string,
  ctx: VerifyContext,
): { ok: true; payment: Payment } | { ok: false; code: VerifyError } {
  try {
    return check(token, ctx);
  } catch {
    return { ok: false, code: "malformed" };
  }
}

function check(
  token: string,
  ctx: VerifyContext,
): { ok: true; payment: Payment } | { ok: false; code: VerifyError } {
  const fail = (code: VerifyError) => ({ ok: false as const, code });
  const vendor = ctx.mode === "vendor";

  // 1. Prefix, base64url, CBOR shape, field types, version 1
  let t: PaymentToken;
  try {
    t = decodeToken(token);
  } catch {
    return fail("malformed");
  }
  const a = t.allowance;

  // 2. Issuer signature on the allowance
  if (!verifySignature(a.issuerSignature, a.raw, ctx.issuerPublicKey)) {
    return fail("bad_allowance_signature");
  }
  // 3. Device signature on the token, using the allowance's device key
  if (!verifySignature(t.deviceSignature, t.raw, a.devicePublicKey)) {
    return fail("bad_token_signature");
  }

  if (vendor) {
    // 4. Not expired, with slack for wrong phone clocks
    if (ctx.now > a.expiresAt + CLOCK_SLACK_SECONDS) return fail("allowance_expired");
    // 5. For this vendor
    if (ctx.vendorId === undefined || t.vendorId !== ctx.vendorId.toLowerCase()) {
      return fail("wrong_vendor");
    }
    // 6. For the request on screen
    let pending;
    try {
      pending = ctx.pendingRequest === undefined ? undefined : decodeRequest(ctx.pendingRequest);
    } catch {
      pending = undefined;
    }
    if (!pending || !bytesEqual(pending.requestId, t.requestId)) return fail("wrong_request");
    // 7. For the amount asked
    if (t.amountKobo !== pending.amountKobo) return fail("wrong_amount");
  }

  // 8. Within the per-payment limits
  if (t.amountKobo < MIN_PAYMENT_KOBO || t.amountKobo > a.maxPaymentKobo) {
    return fail("over_payment_limit");
  }
  // 9. Within the allowance
  if (t.amountKobo > t.cumulativeKobo || t.cumulativeKobo > a.amountKobo) {
    return fail("over_allowance");
  }
  // 10. Seqs start at 1
  if (t.seq < 1) return fail("malformed");

  const allowanceId = toHex(a.allowanceId);
  // 11. Not already received on this phone
  if (vendor && ctx.hasSeen?.(allowanceId, t.seq)) return fail("already_used");

  return {
    ok: true,
    payment: {
      allowanceId,
      seq: t.seq,
      payerId: a.userId,
      devicePublicKey: toHex(a.devicePublicKey),
      vendorId: t.vendorId,
      requestId: toHex(t.requestId),
      amountKobo: t.amountKobo,
      cumulativeKobo: t.cumulativeKobo,
      createdAt: t.createdAt,
      expiresAt: a.expiresAt,
      token,
    },
  };
}
