// Upload every payment this phone knows about that the server hasn't confirmed (TASK-03 §7).
// Both sides upload: the payer its spentLog, the vendor its outbox. Never throws to the UI.
import { tokenKey } from "@kobo/engine";
import { api, ApiError, type SettleResult } from "./api";
import { setSyncing } from "./online";
import * as store from "./store";

export const BATCH_SIZE = 50;

export interface SyncSummary {
  sent: number;
  settled: number;
  rejected: number;
  /** False if a batch got no answer; the rest wait for the next sync. */
  complete: boolean;
}

/** Tokens waiting to sync: payer tokens whose seq isn't confirmed, and waiting outbox items. */
export async function pendingTokens(): Promise<string[]> {
  const tokens = new Set<string>();
  for (const a of await store.getAllowances()) {
    a.spentLog.forEach((token, i) => {
      // spentLog is in seq order and seqs start at 1.
      if (!a.syncedSeqs.includes(i + 1)) tokens.add(token);
    });
  }
  for (const item of await store.getOutbox()) {
    if (item.status === "waiting") tokens.add(item.token);
  }
  return [...tokens];
}

export async function pendingCount(): Promise<number> {
  return (await pendingTokens()).length;
}

async function apply(results: SettleResult[]): Promise<{ settled: number; rejected: number }> {
  const outbox = new Map((await store.getOutbox()).map((o) => [o.token, o]));
  const allowances = new Map((await store.getAllowances()).map((a) => [a.allowanceId, a]));
  const touched = new Set<string>();
  let settled = 0;
  let rejected = 0;

  for (const r of results) {
    // settled, duplicate: the server has it. double_spend: the vendor holding it is paid anyway (MONEY-7).
    const ok = r.status !== "invalid";
    if (ok) settled += 1;
    else rejected += 1;

    if (outbox.has(r.token)) {
      await store.updateOutbox(
        r.token,
        ok ? { status: "settled" } : { status: "rejected", reason: r.reason },
      );
    }

    // Payer side: mark the seq confirmed, whatever the verdict, so it isn't sent forever.
    let key: { allowanceId: string; seq: number };
    try {
      key = ok ? { allowanceId: r.allowanceId, seq: r.seq } : tokenKey(r.token);
    } catch {
      continue;
    }
    const state = allowances.get(key.allowanceId);
    if (state && state.spentLog.includes(r.token) && !state.syncedSeqs.includes(key.seq)) {
      state.syncedSeqs = [...state.syncedSeqs, key.seq].sort((a, b) => a - b);
      touched.add(state.allowanceId);
    }
  }
  for (const id of touched) await store.saveAllowance(allowances.get(id)!);
  return { settled, rejected };
}

let running: Promise<SyncSummary> | null = null;

/** Sync now. Concurrent calls share one run. */
export function syncNow(): Promise<SyncSummary> {
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

async function run(): Promise<SyncSummary> {
  const summary: SyncSummary = { sent: 0, settled: 0, rejected: 0, complete: true };
  let tokens: string[];
  try {
    tokens = await pendingTokens();
  } catch (err) {
    console.error("[sync] couldn't read what's waiting", err);
    return { ...summary, complete: false };
  }
  if (tokens.length === 0) return summary;

  setSyncing(true);
  try {
    for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
      const batch = tokens.slice(i, i + BATCH_SIZE);
      try {
        const { results } = await api.settle(batch, tokens.length - i);
        const { settled, rejected } = await apply(results);
        summary.sent += batch.length;
        summary.settled += settled;
        summary.rejected += rejected;
      } catch (err) {
        if (!(err instanceof ApiError && err.code === "network")) {
          console.error("[sync] settlement upload failed", err);
        }
        summary.complete = false;
        break;
      }
    }
    if (summary.sent > 0) await refreshCaches();
  } finally {
    setSyncing(false);
  }
  return summary;
}

/** After a sync: fresh balances for the home screen. Failure just keeps the old cache. */
async function refreshCaches(): Promise<void> {
  try {
    await store.setCache("me", await api.me());
  } catch {
    // The next screen load tries again.
  }
}
