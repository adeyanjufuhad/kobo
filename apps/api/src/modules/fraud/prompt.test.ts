import type { FraudEvidence } from "@kobo/shared/api";
import { describe, expect, it } from "vitest";
import { evidenceForModel, SYSTEM_PROMPT, whoPaid } from "./prompt";

const evidence = (fromWalletKobo: number, fromLossKobo: number): FraudEvidence => ({
  kind: "double_spend",
  payments: [],
  allowance: {
    amountKobo: 100_000,
    maxPaymentKobo: 100_000,
    issuedAt: "2026-12-15T08:00:00.000Z",
    expiresAt: "2026-12-18T08:00:00.000Z",
    closedAt: null,
    closingSeq: null,
    deviceAgeDays: 0,
  },
  cover: { fromWalletKobo, fromLossKobo },
  payer: { role: "student", accountAgeDays: 0, devices: 1, pastCases: 0, recent: [] },
  hints: {
    sameRequest: false,
    sameDeviceKey: true,
    differentVendors: true,
    secondsBetweenTokens: 0,
  },
});

describe("whoPaid", () => {
  it("says Kobo lost nothing when the payer's money was enough", () => {
    expect(whoPaid({ fromWalletKobo: 0, fromLossKobo: 0 })).toBe(
      "The payer's own offline money was enough for both payments. Kobo lost nothing.",
    );
    expect(whoPaid({ fromWalletKobo: 50_000, fromLossKobo: 0 })).toMatch(
      /₦500 came from the payer's wallet\. Kobo lost nothing\.$/,
    );
  });

  it("gives the exact amount when Kobo covered some of it", () => {
    expect(whoPaid({ fromWalletKobo: 0, fromLossKobo: 200_000 })).toContain("Kobo covered ₦2,000");
    const both = whoPaid({ fromWalletKobo: 30_000, fromLossKobo: 20_000 });
    expect(both).toContain("₦300 came from the payer's wallet");
    expect(both).toContain("Kobo covered ₦200");
  });

  it("is what the model sees, and the prompt no longer claims Kobo always covers", () => {
    expect(JSON.parse(evidenceForModel(evidence(0, 0))).whoPaid).toContain("Kobo lost nothing");
    expect(SYSTEM_PROMPT).not.toContain("Kobo covered the gap");
  });
});
