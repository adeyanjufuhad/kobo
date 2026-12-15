// AI_LAYER.md §6: the daily nudge run. Facts come from other modules; rules.ts picks the message.
import { and, eq, gte, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { openAllowanceSummary } from "../allowances";
import { users } from "../auth/schema";
import { sendTelegram } from "../bot";
import { getBalances } from "../ledger";
import { payouts } from "../payouts/schema";
import { lagosToday } from "../settlement";
import { paymentTokens } from "../settlement/schema";
import { NUDGE_RULES, type NudgeRule, pickNudge, type UserFacts } from "./rules";
import { nudgesSent } from "./schema";

const DAY_MS = 86_400_000;
/** Telegram allows about 30 messages a second; stay at 25. */
const SEND_GAP_MS = 40;

export interface NudgeRunResult {
  day: string;
  checked: number;
  sent: number;
  failed: number;
  byRule: Record<NudgeRule, number>;
}

type Person = {
  id: string;
  role: "student" | "vendor";
  lastSyncAt: Date | null;
  lastSyncPendingCount: number | null;
};

async function gatherFacts(p: Person, now: Date): Promise<UserFacts> {
  const db = getDb();
  const [balances, open, paid, lastPayout] = await Promise.all([
    getBalances(p.id),
    p.role === "student" ? openAllowanceSummary(p.id, now) : Promise.resolve([]),
    p.role === "student"
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(paymentTokens)
          .where(
            and(
              eq(paymentTokens.payerId, p.id),
              gte(paymentTokens.createdAtDevice, new Date(now.getTime() - 3 * DAY_MS)),
            ),
          )
      : Promise.resolve([{ n: 0 }]),
    p.role === "vendor"
      ? db
          .select({ at: max(payouts.createdAt) })
          .from(payouts)
          .where(eq(payouts.userId, p.id))
      : Promise.resolve([{ at: null }]),
  ]);
  const live = open.filter((a) => a.amountKobo > a.settledKobo);
  const ends = live.map((a) => Date.parse(a.expiresAt)).sort((x, y) => x - y)[0];
  return {
    role: p.role,
    walletKobo: balances.walletKobo,
    offlineKobo: balances.offlineReservedKobo,
    offlineEndsAt: ends === undefined ? null : new Date(ends),
    paidRecently: Number(paid[0]?.n ?? 0) > 0,
    lastSyncAt: p.lastSyncAt,
    lastSyncPendingCount: p.lastSyncPendingCount ?? 0,
    lastPayoutAt: lastPayout[0]?.at ? new Date(lastPayout[0].at) : null,
  };
}

/**
 * Sends at most one nudge per linked, unfrozen student or vendor per Lagos day. The
 * `nudges_sent` row goes in first and the message is sent only if it went in, so a second
 * run the same day sends nothing.
 */
export async function runNudges(
  now: Date = new Date(),
  opts: { gapMs?: number } = {},
): Promise<NudgeRunResult> {
  const gap = opts.gapMs ?? SEND_GAP_MS;
  const day = lagosToday(now);
  const people = (await getDb()
    .select({
      id: users.id,
      role: users.role,
      lastSyncAt: users.lastSyncAt,
      lastSyncPendingCount: users.lastSyncPendingCount,
    })
    .from(users)
    .where(
      and(
        isNotNull(users.telegramChatId),
        isNull(users.frozenAt),
        inArray(users.role, ["student", "vendor"]),
      ),
    )) as Person[];

  const result: NudgeRunResult = {
    day,
    checked: people.length,
    sent: 0,
    failed: 0,
    byRule: Object.fromEntries(NUDGE_RULES.map((r) => [r, 0])) as Record<NudgeRule, number>,
  };
  for (const p of people) {
    const nudge = pickNudge(await gatherFacts(p, now), now);
    if (!nudge) continue;
    const inserted = await getDb()
      .insert(nudgesSent)
      .values({ userId: p.id, day, rule: nudge.rule })
      .onConflictDoNothing()
      .returning({ userId: nudgesSent.userId });
    if (inserted.length === 0) continue;
    const outcome = await sendTelegram(p.id, nudge.text);
    if (outcome === "sent") {
      result.sent += 1;
      result.byRule[nudge.rule] += 1;
    } else {
      result.failed += 1;
    }
    if (gap > 0) await new Promise((r) => setTimeout(r, gap));
  }
  return result;
}
