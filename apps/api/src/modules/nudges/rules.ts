// AI_LAYER.md §6: pure rules and fixed templates. No model call, ever (AI-3).
import { formatKobo } from "@kobo/shared/money";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export const NUDGE_RULES = ["unsynced", "expiring", "low_offline", "cash_waiting"] as const;
export type NudgeRule = (typeof NUDGE_RULES)[number];

export interface UserFacts {
  role: "student" | "vendor";
  walletKobo: number;
  /** Offline money not yet settled, across open allowances. */
  offlineKobo: number;
  /** When the earliest open allowance ends, or null with none open. */
  offlineEndsAt: Date | null;
  /** The student paid someone in the last 3 days. */
  paidRecently: boolean;
  lastSyncAt: Date | null;
  lastSyncPendingCount: number;
  lastPayoutAt: Date | null;
}

export interface NudgeMessage {
  rule: NudgeRule;
  text: string;
}

const lagosDate = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);

export function unsynced(f: UserFacts, now: Date): NudgeMessage | null {
  if (f.role !== "vendor" || f.lastSyncPendingCount <= 0) return null;
  if (f.lastSyncAt && now.getTime() - f.lastSyncAt.getTime() <= DAY_MS) return null;
  const n = f.lastSyncPendingCount;
  return {
    rule: "unsynced",
    text:
      n === 1
        ? "You have 1 payment waiting. Open Kobo with data to collect it."
        : `You have ${n} payments waiting. Open Kobo with data to collect them.`,
  };
}

export function expiring(f: UserFacts, now: Date): NudgeMessage | null {
  if (f.role !== "student" || f.offlineKobo <= 0 || !f.offlineEndsAt) return null;
  const left = f.offlineEndsAt.getTime() - now.getTime();
  if (left <= 0 || left >= DAY_MS) return null;
  const when = lagosDate(f.offlineEndsAt) === lagosDate(now) ? "today" : "tomorrow";
  return {
    rule: "expiring",
    text: `Your offline money (${formatKobo(f.offlineKobo)}) expires ${when}. Open Kobo with data to renew it.`,
  };
}

export function lowOffline(f: UserFacts): NudgeMessage | null {
  if (f.role !== "student" || f.offlineKobo >= 50_000 || !f.paidRecently) return null;
  return {
    rule: "low_offline",
    text: `Your offline money is ${formatKobo(f.offlineKobo)}. Top it up while you have data so you're not stuck at the counter.`,
  };
}

export function cashWaiting(f: UserFacts, now: Date): NudgeMessage | null {
  if (f.role !== "vendor" || f.walletKobo <= 2_000_000) return null;
  if (f.lastPayoutAt && now.getTime() - f.lastPayoutAt.getTime() < 3 * DAY_MS) return null;
  return {
    rule: "cash_waiting",
    text: `You have ${formatKobo(f.walletKobo)} in Kobo. Send /cashout to move it to your bank.`,
  };
}

/** The one nudge to send, in §6 priority order, or null. */
export function pickNudge(f: UserFacts, now: Date): NudgeMessage | null {
  return unsynced(f, now) ?? expiring(f, now) ?? lowOffline(f) ?? cashWaiting(f, now);
}
