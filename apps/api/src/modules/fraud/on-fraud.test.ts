// TASK-04 (Habeeb) §6 on-fraud.test.ts: one case per (allowance, seq), never throws, and the
// evidence holds no personal identifiers (SEC-2). Groq and Telegram are mocked (TEST-2).
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createUser, issueTestAllowance, payOffline, uniquePhone } from "../../../test/fixtures";
import type { Tx } from "../../db/client";
import { chat } from "../ai";
import { users } from "../auth/schema";
import { settleTokens } from "../settlement/service";
import { onFraudDetected, type FraudEvent } from "./index";
import { fraudCases } from "./schema";

vi.mock("../ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ai")>()),
  chat: vi.fn(),
}));
vi.mock("../bot", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../bot")>()),
  sendTelegram: vi.fn(async () => "sent" as const),
}));

const GOOD = {
  summary: "Two ₦800 payments used seq 1 of the same ₦1,000 allowance.",
  messageToUser:
    "A payment from your offline money was used twice. Your account is paused while a person checks.",
  suggestedAction: "keep_frozen",
  confidence: "medium",
  likelyInnocentReason: "",
};

beforeEach(() => {
  vi.mocked(chat).mockReset();
  vi.mocked(chat).mockResolvedValue({
    message: { role: "assistant", content: JSON.stringify(GOOD) },
    model: "test",
    usage: { promptTokens: 1, completionTokens: 1 },
  });
});
afterAll(async () => closeTestDb());

/** Settles seq 1 twice (₦800 each, to two vendors) and returns the event settlement reported. */
async function stageDoubleSpend(tx: Tx): Promise<{ event: FraudEvent; payerId: string }> {
  const v1 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
  const v2 = await createUser(tx, {
    role: "vendor",
    phone: uniquePhone(),
    businessName: "Seun's Printing",
  });
  const a = await issueTestAllowance(tx, { fundKobo: 130_000, amountKobo: 100_000 });
  const first = payOffline(a.state, a.device.privateKey, v1, 80_000).token;
  const second = payOffline(a.state, a.device.privateKey, v2, 80_000).token;
  await settleTokens([first], { userId: v1.id });
  await settleTokens([second], { userId: v2.id });
  return {
    payerId: a.payer.id,
    event: {
      payerId: a.payer.id,
      allowanceId: a.allowanceId,
      seq: 1,
      tokens: [first, second],
      kind: "double_spend",
      coveredFromWalletKobo: 30_000,
      coveredFromLossKobo: 30_000,
    },
  };
}

describe("onFraudDetected", () => {
  it("creates one case even when called 3 times", async () => {
    await withTestTx(async (tx) => {
      const { event, payerId } = await stageDoubleSpend(tx); // settlement's call is the first
      await onFraudDetected(event);
      await onFraudDetected(event);
      const rows = await tx.select().from(fraudCases).where(eq(fraudCases.payerId, payerId));
      expect(rows).toHaveLength(1);
      expect(rows[0]!.summary).toBe(GOOD.summary);
      expect(chat).toHaveBeenCalledTimes(1);
    });
  });

  it("never throws when the review fails, and still records the case", async () => {
    await withTestTx(async (tx) => {
      vi.mocked(chat).mockRejectedValue(new Error("socket hang up"));
      const { payerId } = await stageDoubleSpend(tx);
      const [row] = await tx.select().from(fraudCases).where(eq(fraudCases.payerId, payerId));
      expect(row?.suggestedAction).toBe("needs_human");
      expect(row?.summary).toBe("The review didn't finish. Look at the evidence.");

      // Even unreadable tokens don't throw into settlement.
      await expect(
        onFraudDetected({
          payerId,
          allowanceId: "00".repeat(16),
          seq: 9,
          tokens: ["not a token", "nor this"],
          kind: "double_spend",
          coveredFromWalletKobo: 0,
          coveredFromLossKobo: 0,
        }),
      ).resolves.toBeUndefined();
    });
  });

  it("evidence has no phone, matric, payer name or token text", async () => {
    await withTestTx(async (tx) => {
      vi.mocked(chat).mockImplementation(async (input) => {
        const text = JSON.stringify(input.messages);
        const [payer] = await tx.select().from(users).where(eq(users.id, sent.payerId!));
        for (const secret of [payer!.phone, payer!.matric!, payer!.name, ...sent.tokens]) {
          expect(text).not.toContain(secret);
        }
        return {
          message: { role: "assistant", content: JSON.stringify(GOOD) },
          model: "test",
          usage: { promptTokens: 1, completionTokens: 1 },
        };
      });
      const sent: { payerId?: string; tokens: string[] } = { tokens: [] };
      const v1 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const v2 = await createUser(tx, {
        role: "vendor",
        phone: uniquePhone(),
        businessName: "Seun's Printing",
      });
      const a = await issueTestAllowance(tx, { fundKobo: 130_000, amountKobo: 100_000 });
      await tx
        .update(users)
        .set({ matric: "CSC/2021/123", name: "Tolu Adebayo-Ola" })
        .where(eq(users.id, a.payer.id));
      sent.payerId = a.payer.id;
      const first = payOffline(a.state, a.device.privateKey, v1, 80_000).token;
      const second = payOffline(a.state, a.device.privateKey, v2, 80_000).token;
      sent.tokens = [first, second];
      await settleTokens([first], { userId: v1.id });
      await settleTokens([second], { userId: v2.id });

      const [row] = await tx.select().from(fraudCases).where(eq(fraudCases.payerId, a.payer.id));
      const stored = JSON.stringify(row!.evidence);
      for (const secret of [a.payer.phone, "CSC/2021/123", "Tolu Adebayo-Ola", first, second]) {
        expect(stored).not.toContain(secret);
      }
      expect(chat).toHaveBeenCalledTimes(1);
      // What the evidence does hold (AI_LAYER.md §5.2).
      expect(row!.evidence).toMatchObject({
        kind: "double_spend",
        payments: [
          { seq: 1, amountKobo: 80_000, vendorName: "Mama Tolu Foods", settledFirst: true },
          { seq: 1, amountKobo: 80_000, vendorName: "Seun's Printing", settledFirst: false },
        ],
        cover: { fromWalletKobo: 30_000, fromLossKobo: 30_000 },
        payer: { role: "student", devices: 1, pastCases: 0 },
        hints: { sameDeviceKey: true, differentVendors: true, sameRequest: false },
      });
    });
  });
});
