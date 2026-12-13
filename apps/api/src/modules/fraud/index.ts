// Public contract for fraud review (TASK-04, AI_LAYER.md §5). Settlement calls onFraudDetected
// after it has paid both vendors, covered the gap and frozen the payer.
import { createCase, reviewCase } from "./service";

export { fraudRoutes } from "./routes";

export interface FraudEvent {
  payerId: string;
  /** Hex. */
  allowanceId: string;
  seq: number;
  /** [the token that settled first, the conflicting one]; the same token twice for overspend. */
  tokens: [string, string];
  kind: "double_spend" | "overspend" | "after_close";
  coveredFromWalletKobo: number;
  coveredFromLossKobo: number;
}

/** How long settlement waits for the review before answering the upload; the cron finishes it. */
const REVIEW_WAIT_MS = 20_000;

/**
 * Records the case once per (allowance, seq) and asks for the review. Never throws (§5.1):
 * settlement has already done everything that matters. Logs ids only (SEC-2), never tokens.
 */
export async function onFraudDetected(e: FraudEvent): Promise<void> {
  try {
    const caseId = await createCase(e);
    if (!caseId) return; // a re-upload of tokens we already have a case for
    console.warn(`[fraud] case ${caseId}: ${e.kind} by ${e.payerId} on ${e.allowanceId}:${e.seq}`);
    // No waitUntil here (@vercel/functions isn't a dependency), so wait with a cap; if the cap
    // wins, the summary stays null and POST /v1/cron/retry-fraud-reviews picks the case up.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cap = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), REVIEW_WAIT_MS);
    });
    const review = reviewCase(caseId).catch((err: unknown) => {
      console.error(
        `[fraud] case ${caseId}: review threw`,
        err instanceof Error ? err.message : err,
      );
      return "failed" as const;
    });
    const outcome = await Promise.race([review, cap]);
    clearTimeout(timer);
    if (outcome === "timeout")
      console.warn(`[fraud] case ${caseId}: review still running; cron retries`);
  } catch (err) {
    console.error("[fraud] onFraudDetected failed", err instanceof Error ? err.message : err);
  }
}
