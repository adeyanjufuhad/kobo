// The token must fit one QR code a mid-range camera reads quickly (OFFLINE_PROTOCOL.md §5.3).
import { describe, expect, it } from "vitest";
import {
  createPaymentToken,
  MAX_ALLOWANCE_KOBO,
  MAX_PAYMENT_KOBO,
  MAX_VENDOR_NAME,
  newPayerState,
} from "../src/index";
import { DEVICE_KEY, makeAllowance, makeRequest, NOW } from "./fixtures";

describe("token size", () => {
  it("stays under 400 characters in the worst case", () => {
    const allowance = makeAllowance({
      amountKobo: MAX_ALLOWANCE_KOBO,
      maxPaymentKobo: MAX_PAYMENT_KOBO,
    });
    const state = {
      ...newPayerState(allowance),
      nextSeq: 999,
      cumulativeKobo: MAX_ALLOWANCE_KOBO - MAX_PAYMENT_KOBO,
    };
    const request = makeRequest({
      vendorName: "W".repeat(MAX_VENDOR_NAME),
      amountKobo: MAX_PAYMENT_KOBO,
    });
    const ok = createPaymentToken(state, request, DEVICE_KEY, NOW);
    if (!ok.ok) throw new Error(ok.error);

    console.log(
      `worst-case sizes: token ${ok.token.length} chars, allowance ${allowance.length}, request ${request.length}`,
    );
    expect(ok.token.length).toBeLessThan(400);
    expect(request.length).toBeLessThan(200);
  });
});
