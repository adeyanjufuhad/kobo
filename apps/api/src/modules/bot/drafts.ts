// Cash-out drafts (AI-1). The bot and the assistant only ever create a draft; the payout is
// requested only when the linked person taps Confirm, with the draft id as the idempotency key.
import { and, eq, lt } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { getDb } from "../../db/client";
import { ApiError } from "../../lib/errors";
import { getBankDetails, getUser } from "../auth";
import { getBalances } from "../ledger";
import { requestPayout, type PayoutResult } from "./data";
import { text } from "./format";
import { payoutDrafts } from "./schema";

export const MIN_PAYOUT_KOBO = 50_000;
export const DRAFT_TTL_MS = 15 * 60 * 1000;
const STALE_DRAFT_MS = 60 * 60 * 1000;

/** Telegram callback data for the draft's buttons. */
export const draftData = {
  confirm: (id: string) => `pd:c:${id}`,
  cancel: (id: string) => `pd:x:${id}`,
  chooseAmount: "pd:a",
};

export function draftButtons(draftId: string): { text: string; data: string }[][] {
  return [
    [
      { text: "Confirm", data: draftData.confirm(draftId) },
      { text: "Cancel", data: draftData.cancel(draftId) },
    ],
    [{ text: "Choose amount", data: draftData.chooseAmount }],
  ];
}

/**
 * Checks what the payout itself would refuse, so a draft is only shown when Confirm can work.
 * Throws ApiError with the API's codes (payout_too_small, bank_not_set, insufficient_funds…).
 */
export async function createPayoutDraft(
  userId: string,
  amountKobo: number,
): Promise<{ draftId: string; summary: string }> {
  const user = await getUser(userId);
  if (!user) throw new ApiError("not_found", 404);
  if (user.role !== "vendor") throw new ApiError("forbidden", 403);
  if (user.frozen) throw new ApiError("account_frozen", 403);
  if (!Number.isSafeInteger(amountKobo) || amountKobo < MIN_PAYOUT_KOBO) {
    throw new ApiError("payout_too_small", 400);
  }
  const bank = await getBankDetails(userId);
  if (!bank) throw new ApiError("bank_not_set", 409);
  const { walletKobo } = await getBalances(userId);
  if (amountKobo > walletKobo) throw new ApiError("insufficient_funds", 409);

  const draftId = uuidv7();
  await getDb().insert(payoutDrafts).values({ id: draftId, userId, amountKobo });
  return { draftId, summary: text.draft(amountKobo, bank) };
}

export type ConfirmOutcome =
  | { kind: "not_yours" }
  | { kind: "expired" }
  | { kind: "cancelled" }
  | { kind: "payout"; result: PayoutResult; amountKobo: number };

/**
 * The Confirm button. The draft must be the tapping user's, open and under 15 minutes old. It's
 * marked confirmed first, then the payout is requested; a second tap asks again with the same
 * key, which pays once.
 */
export async function confirmDraft(
  draftId: string,
  userId: string,
  now: Date = new Date(),
): Promise<ConfirmOutcome> {
  const db = getDb();
  const [draft] = await db.select().from(payoutDrafts).where(eq(payoutDrafts.id, draftId)).limit(1);
  if (!draft || draft.userId !== userId) return { kind: "not_yours" };
  if (draft.status === "cancelled") return { kind: "cancelled" };
  if (draft.status === "expired") return { kind: "expired" };
  if (draft.status === "open") {
    if (now.getTime() - draft.createdAt.getTime() > DRAFT_TTL_MS) {
      await db
        .update(payoutDrafts)
        .set({ status: "expired" })
        .where(and(eq(payoutDrafts.id, draftId), eq(payoutDrafts.status, "open")));
      return { kind: "expired" };
    }
    await db
      .update(payoutDrafts)
      .set({ status: "confirmed" })
      .where(and(eq(payoutDrafts.id, draftId), eq(payoutDrafts.status, "open")));
  }
  const result = await requestPayout(userId, draft.amountKobo, draftId);
  if (result.ok) {
    await db
      .update(payoutDrafts)
      .set({ payoutId: result.payout.id })
      .where(eq(payoutDrafts.id, draftId));
  }
  return { kind: "payout", result, amountKobo: draft.amountKobo };
}

/** The Cancel button. Only an open draft of this user's can be cancelled. */
export async function cancelDraft(
  draftId: string,
  userId: string,
): Promise<"cancelled" | "not_yours" | "too_late"> {
  const db = getDb();
  const [draft] = await db.select().from(payoutDrafts).where(eq(payoutDrafts.id, draftId)).limit(1);
  if (!draft || draft.userId !== userId) return "not_yours";
  const rows = await db
    .update(payoutDrafts)
    .set({ status: "cancelled" })
    .where(and(eq(payoutDrafts.id, draftId), eq(payoutDrafts.status, "open")))
    .returning({ id: payoutDrafts.id });
  return rows.length > 0 ? "cancelled" : "too_late";
}

/** For the cleanup cron: open drafts older than an hour become expired. */
export async function expireStaleDrafts(now: Date = new Date()): Promise<number> {
  const rows = await getDb()
    .update(payoutDrafts)
    .set({ status: "expired" })
    .where(
      and(
        eq(payoutDrafts.status, "open"),
        lt(payoutDrafts.createdAt, new Date(now.getTime() - STALE_DRAFT_MS)),
      ),
    )
    .returning({ id: payoutDrafts.id });
  return rows.length;
}
