// Fraud cases (AI_LAYER.md §5): record the case, ask the review model for an explanation, and
// let an admin resolve it. Nothing here moves money; only resolve() may call unfreezeUser.
import { fromHex } from "@kobo/engine";
import {
  FraudEvidence,
  type FraudCase,
  type FraudCaseSummary,
  type FraudResolution,
} from "@kobo/shared/api";
import { and, asc, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { getDb } from "../../db/client";
import { ApiError } from "../../lib/errors";
import { AiError, chat, fraudModel } from "../ai";
import { unfreezeUser } from "../auth";
import { users } from "../auth/schema";
import { sendTelegram } from "../bot";
import { gatherEvidence } from "./evidence";
import type { FraudEvent } from "./index";
import { FALLBACK_REVIEW, REVIEW_SCHEMA, Review, SYSTEM_PROMPT, evidenceForModel } from "./prompt";
import { fraudCases } from "./schema";

/** After this many rate-limited or failed attempts, the fallback is saved. */
export const MAX_REVIEW_ATTEMPTS = 5;
/** Cases the retry cron reviews per run (one model call each). */
export const RETRY_BATCH = 5;

/** Inserts the case once per (allowance, seq). Returns its id, or null if it already existed. */
export async function createCase(e: FraudEvent): Promise<string | null> {
  const evidence = await gatherEvidence(e);
  const [row] = await getDb()
    .insert(fraudCases)
    .values({
      id: uuidv7(),
      payerId: e.payerId,
      allowanceId: fromHex(e.allowanceId),
      seq: e.seq,
      evidence,
    })
    .onConflictDoNothing({ target: [fraudCases.allowanceId, fraudCases.seq] })
    .returning({ id: fraudCases.id });
  return row?.id ?? null;
}

export type ReviewOutcome = "reviewed" | "fallback" | "retry_later" | "skipped";

/**
 * One model call for an open case with no summary yet. Saves the answer (or the fallback when
 * the answer is unusable or attempts run out), then tells the payer on Telegram if linked.
 */
export async function reviewCase(caseId: string): Promise<ReviewOutcome> {
  const db = getDb();
  const [c] = await db.select().from(fraudCases).where(eq(fraudCases.id, caseId)).limit(1);
  if (!c || c.status !== "open" || c.summary !== null) return "skipped";

  let review: Review;
  try {
    const evidence = FraudEvidence.parse(c.evidence);
    const result = await chat({
      route: "fraud",
      userId: c.payerId,
      model: fraudModel(),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Evidence (JSON):\n${evidenceForModel(evidence)}` },
      ],
      responseFormat: { name: "fraud_review", schema: REVIEW_SCHEMA },
      maxCompletionTokens: 800,
      temperature: 0.2,
    });
    const parsed = Review.safeParse(safeJson(result.message.content));
    if (parsed.success) {
      review = parsed.data;
    } else {
      console.warn(`[fraud] case ${caseId}: the review answer didn't match the schema`);
      review = FALLBACK_REVIEW;
    }
  } catch (err) {
    if (err instanceof AiError && (err.code === "rate_limited" || err.code === "unavailable")) {
      const attempts = c.reviewAttempts + 1;
      if (attempts < MAX_REVIEW_ATTEMPTS) {
        await db
          .update(fraudCases)
          .set({ reviewAttempts: attempts })
          .where(eq(fraudCases.id, caseId));
        console.warn(
          `[fraud] case ${caseId}: review ${err.code}, attempt ${attempts}; cron retries`,
        );
        return "retry_later";
      }
    } else {
      console.error(
        `[fraud] case ${caseId}: review failed`,
        err instanceof Error ? err.message : err,
      );
    }
    review = FALLBACK_REVIEW;
  }

  // `summary is null` makes the save happen once even if the cron and settlement race.
  const [saved] = await db
    .update(fraudCases)
    .set({
      summary: review.summary,
      messageToUser: review.messageToUser,
      suggestedAction: review.suggestedAction,
      confidence: review.confidence,
      likelyInnocentReason: review.likelyInnocentReason || null,
      reviewAttempts: sql`${fraudCases.reviewAttempts} + 1`,
    })
    .where(and(eq(fraudCases.id, caseId), isNull(fraudCases.summary)))
    .returning({ payerId: fraudCases.payerId });
  if (!saved) return "skipped";

  await sendTelegram(saved.payerId, review.messageToUser);
  return review === FALLBACK_REVIEW ? "fallback" : "reviewed";
}

function safeJson(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** POST /v1/cron/retry-fraud-reviews: open cases with no summary, oldest first, at most 5. */
export async function retryPendingReviews(): Promise<{ attempted: number; reviewed: number }> {
  const pending = await getDb()
    .select({ id: fraudCases.id })
    .from(fraudCases)
    .where(
      and(
        eq(fraudCases.status, "open"),
        isNull(fraudCases.summary),
        lt(fraudCases.reviewAttempts, MAX_REVIEW_ATTEMPTS),
      ),
    )
    .orderBy(asc(fraudCases.createdAt))
    .limit(RETRY_BATCH);
  let reviewed = 0;
  for (const { id } of pending) {
    const outcome = await reviewCase(id);
    if (outcome === "reviewed" || outcome === "fallback") reviewed += 1;
  }
  return { attempted: pending.length, reviewed };
}

// Admin reads ----------------------------------------------------------------------------

const resolver = alias(users, "resolver");

const atStake = (evidence: unknown): number => {
  const cover = (evidence as { cover?: { fromWalletKobo?: number; fromLossKobo?: number } }).cover;
  return (cover?.fromWalletKobo ?? 0) + (cover?.fromLossKobo ?? 0);
};

function toSummary(c: typeof fraudCases.$inferSelect, payerName: string): FraudCaseSummary {
  const evidence = c.evidence as { kind?: FraudCaseSummary["kind"] };
  return {
    id: c.id,
    createdAt: c.createdAt.toISOString(),
    payerName,
    kind: evidence.kind ?? "double_spend",
    atStakeKobo: atStake(c.evidence),
    suggestedAction: c.suggestedAction,
    confidence: c.confidence,
    status: c.status,
  };
}

export async function listCases(status: "open" | "resolved"): Promise<FraudCaseSummary[]> {
  const rows = await getDb()
    .select({ c: fraudCases, payerName: users.name })
    .from(fraudCases)
    .innerJoin(users, eq(users.id, fraudCases.payerId))
    .where(eq(fraudCases.status, status))
    .orderBy(desc(fraudCases.createdAt))
    .limit(200);
  return rows.map((r) => toSummary(r.c, r.payerName));
}

export async function getCase(id: string): Promise<FraudCase | null> {
  const [row] = await getDb()
    .select({
      c: fraudCases,
      payerName: users.name,
      payerFrozenAt: users.frozenAt,
      resolverName: resolver.name,
    })
    .from(fraudCases)
    .innerJoin(users, eq(users.id, fraudCases.payerId))
    .leftJoin(resolver, eq(resolver.id, fraudCases.resolvedBy))
    .where(eq(fraudCases.id, id))
    .limit(1);
  if (!row) return null;
  const { c } = row;
  return {
    ...toSummary(c, row.payerName),
    payer: { id: c.payerId, name: row.payerName, frozen: row.payerFrozenAt !== null },
    summary: c.summary,
    messageToUser: c.messageToUser,
    likelyInnocentReason: c.likelyInnocentReason,
    reviewAttempts: c.reviewAttempts,
    evidence: FraudEvidence.parse(c.evidence),
    resolution: c.resolution,
    resolutionNote: c.resolutionNote,
    resolvedByName: row.resolverName,
    resolvedAt: c.resolvedAt?.toISOString() ?? null,
  };
}

/**
 * An admin's decision (AI_LAYER.md §5.6). `unfreeze` is the only path in the codebase that
 * lifts a fraud freeze; `keep_frozen` changes nothing but the case. Both record who and why.
 */
export async function resolveCase(
  id: string,
  adminId: string,
  action: FraudResolution,
  note: string,
): Promise<FraudCase> {
  await getDb().transaction(async (tx) => {
    const [c] = await tx
      .select({ status: fraudCases.status, payerId: fraudCases.payerId })
      .from(fraudCases)
      .where(eq(fraudCases.id, id))
      .for("update")
      .limit(1);
    if (!c) throw new ApiError("not_found", 404, "We couldn't find that case.");
    if (c.status === "resolved") {
      throw new ApiError("invalid_input", 400, "This case is already resolved.");
    }
    if (action === "unfreeze") await unfreezeUser(c.payerId, tx);
    await tx
      .update(fraudCases)
      .set({
        status: "resolved",
        resolution: action,
        resolutionNote: note,
        resolvedBy: adminId,
        resolvedAt: new Date(),
      })
      .where(eq(fraudCases.id, id));
  });
  return (await getCase(id))!;
}
