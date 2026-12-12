// STUB (Habeeb's TASK-04 replaces this file): the agreed onFraudDetected signature from
// David's TASK-04 §3, so settlement can call it today. Logs ids only (SEC-2), never tokens.
export interface FraudEvent {
  payerId: string;
  allowanceId: string;
  seq: number;
  tokens: [string, string];
  kind: "double_spend" | "overspend" | "after_close";
  coveredFromWalletKobo: number;
  coveredFromLossKobo: number;
}

export async function onFraudDetected(e: FraudEvent): Promise<void> {
  console.warn(
    `[fraud] ${e.kind} by ${e.payerId} on ${e.allowanceId}:${e.seq}; covered ${e.coveredFromWalletKobo} from wallet, ${e.coveredFromLossKobo} from fraud_loss (stub: review not wired yet)`,
  );
}
