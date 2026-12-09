// ENG-5: these vectors are the contract. If this test fails, every phone in the field breaks.
// The expected texts are read from vectors.json and rebuilt here from its inputs only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compareTokens,
  createPaymentToken,
  createRequest,
  fromHex,
  newPayerState,
  publicKeyFromPrivate,
  signAllowance,
  toHex,
  verifyPaymentToken,
  type PayerState,
} from "../src/index";

const v = JSON.parse(readFileSync(new URL("./vectors.json", import.meta.url), "utf8"));
const inputs = v.inputs;
const issuerKey = fromHex(inputs.issuerPrivateKey);
const deviceKey = fromHex(inputs.devicePrivateKey);

describe("test vectors (ENG-5)", () => {
  it("issuer public key", () => {
    expect(toHex(publicKeyFromPrivate(issuerKey))).toBe(inputs.issuerPublicKey);
  });

  it("allowance", () => {
    const text = signAllowance(
      {
        allowanceId: fromHex(inputs.allowanceId),
        userId: inputs.payerId,
        devicePublicKey: publicKeyFromPrivate(deviceKey),
        amountKobo: inputs.amountKobo,
        maxPaymentKobo: inputs.maxPaymentKobo,
        issuedAt: inputs.issuedAt,
        expiresAt: inputs.expiresAt,
      },
      issuerKey,
    );
    expect(text).toBe(v.allowance);
  });

  const requestFor = (vendor: { id: string; name: string }, r: Record<string, number | string>) =>
    createRequest({
      vendorId: vendor.id,
      vendorName: vendor.name,
      amountKobo: r.amountKobo as number,
      requestId: fromHex(r.requestId as string),
      now: r.now as number,
    });

  it("requests", () => {
    inputs.requests.forEach((r: Record<string, number | string>, i: number) => {
      expect(requestFor(inputs.vendor, r)).toBe(v.requests[i]);
    });
    expect(requestFor(inputs.otherVendor, inputs.doubleSpendRequest)).toBe(v.doubleSpend.request);
  });

  it("payment tokens", () => {
    let state: PayerState = newPayerState(v.allowance);
    inputs.requests.forEach((r: { now: number }, i: number) => {
      const out = createPaymentToken(
        state,
        v.requests[i],
        deviceKey,
        r.now + inputs.payDelaySeconds,
      );
      if (!out.ok) throw new Error(out.error);
      expect(out.token).toBe(v.tokens[i]);
      state = out.state;
    });
  });

  it("double-spend pair", () => {
    const out = createPaymentToken(
      newPayerState(v.allowance),
      v.doubleSpend.request,
      deviceKey,
      inputs.doubleSpendRequest.now + inputs.payDelaySeconds,
    );
    if (!out.ok) throw new Error(out.error);
    expect([v.tokens[0], out.token]).toEqual(v.doubleSpend.pair);
    expect(compareTokens(v.doubleSpend.pair[0], v.doubleSpend.pair[1])).toBe(v.expected.compare);
  });

  it("verify results", () => {
    const issuerPublicKey = fromHex(inputs.issuerPublicKey);
    const check = (token: string, request: string, vendorId: string) =>
      verifyPaymentToken(token, {
        issuerPublicKey,
        now: inputs.verifyAt,
        vendorId,
        pendingRequest: request,
        mode: "vendor",
      });
    v.tokens.forEach((t: string, i: number) => {
      expect(check(t, v.requests[i], inputs.vendor.id)).toEqual(v.expected.tokens[i]);
    });
    expect(check(v.doubleSpend.pair[1], v.doubleSpend.request, inputs.otherVendor.id)).toEqual(
      v.expected.doubleSpendSecond,
    );
  });
});
