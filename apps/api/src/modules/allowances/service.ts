// Allowances (PAYMENTS.md §4): wallet money signed onto one phone for offline payments, and
// the release of whatever wasn't spent, on close or after expiry plus the grace period.
import {
  ALLOWANCE_ID_BYTES,
  ALLOWANCE_TTL_SECONDS,
  MAX_ALLOWANCE_KOBO,
  MAX_PAYMENT_KOBO,
  MIN_PAYMENT_KOBO,
  SETTLEMENT_GRACE_SECONDS,
  fromHex,
  signAllowance,
  toHex,
} from "@kobo/engine";
import type { CloseAllowanceResponse, SettleResult } from "@kobo/shared/api";
import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { getDb, type Tx } from "../../db/client";
import { ApiError } from "../../lib/errors";
import { issuerPrivateKey } from "../../lib/issuer";
import { devices } from "../auth/schema";
import { LedgerError, postJournal, userAccount } from "../ledger";
import { settleTokens } from "../settlement";
import { allowances, type AllowanceRow } from "./schema";

export type { AllowanceRow };

export interface IssueResult {
  allowanceId: string;
  allowance: string;
  amountKobo: number;
  maxPaymentKobo: number;
  expiresAt: string;
}

export type CloseResult = CloseAllowanceResponse;

const seconds = (d: Date) => Math.floor(d.getTime() / 1000);
const GRACE_MS = SETTLEMENT_GRACE_SECONDS * 1000;

/** Open = not closed, not released and not past expiry + grace. */
function isOpen(row: AllowanceRow, now: Date): boolean {
  return (
    row.closedAt === null &&
    row.releasedAt === null &&
    row.expiresAt.getTime() + GRACE_MS > now.getTime()
  );
}

/** The signed allowance text. Ed25519 is deterministic, so re-signing gives the same text. */
function signedText(row: AllowanceRow, devicePublicKey: Uint8Array): string {
  return signAllowance(
    {
      allowanceId: row.id,
      userId: row.userId,
      devicePublicKey,
      amountKobo: row.amountKobo,
      maxPaymentKobo: row.maxPaymentKobo,
      issuedAt: seconds(row.issuedAt),
      expiresAt: seconds(row.expiresAt),
    },
    issuerPrivateKey(),
  );
}

async function deviceKey(tx: Tx, deviceId: string): Promise<Uint8Array> {
  const [device] = await tx
    .select({ publicKey: devices.publicKey })
    .from(devices)
    .where(eq(devices.id, deviceId))
    .limit(1);
  if (!device) throw new ApiError("not_found", 404);
  return device.publicKey;
}

export async function issueAllowance(
  userId: string,
  deviceId: string,
  amountKobo: number,
  now: Date = new Date(),
): Promise<IssueResult> {
  if (!Number.isSafeInteger(amountKobo) || amountKobo < MIN_PAYMENT_KOBO) {
    throw new ApiError("invalid_input", 400, "Check amountKobo: the smallest is ₦50.");
  }
  if (amountKobo > MAX_ALLOWANCE_KOBO) throw new ApiError("allowance_too_large", 400);

  return getDb().transaction(async (tx) => {
    // Lock the device so two loads on the same phone can't both pass the open check.
    const [device] = await tx
      .select({ userId: devices.userId, publicKey: devices.publicKey })
      .from(devices)
      .where(eq(devices.id, deviceId))
      .for("update");
    if (!device || device.userId !== userId) throw new ApiError("not_found", 404);

    const open = await tx
      .select()
      .from(allowances)
      .where(
        and(
          eq(allowances.deviceId, deviceId),
          isNull(allowances.closedAt),
          isNull(allowances.releasedAt),
        ),
      );
    const current = open.find((row) => isOpen(row, now));
    if (current) {
      throw new ApiError("allowance_open", 409, undefined, { allowanceId: toHex(current.id) });
    }

    const id = new Uint8Array(randomBytes(ALLOWANCE_ID_BYTES));
    const issuedAt = new Date(seconds(now) * 1000);
    const expiresAt = new Date((seconds(now) + ALLOWANCE_TTL_SECONDS) * 1000);
    const maxPaymentKobo = Math.min(MAX_PAYMENT_KOBO, amountKobo);
    const [row] = await tx
      .insert(allowances)
      .values({ id, userId, deviceId, amountKobo, maxPaymentKobo, issuedAt, expiresAt })
      .returning();

    const hex = toHex(id);
    const [wallet, reserved] = [
      await userAccount(userId, "wallet", tx),
      await userAccount(userId, "offline_reserved", tx),
    ];
    try {
      await postJournal(
        "allowance_issue",
        hex,
        [
          { accountId: wallet, amountKobo: -amountKobo },
          { accountId: reserved, amountKobo: amountKobo },
        ],
        { tx, meta: { allowanceId: hex, deviceId } },
      );
    } catch (err) {
      if (err instanceof LedgerError && err.code === "insufficient_funds") {
        throw new ApiError("insufficient_funds", 409);
      }
      throw err;
    }

    return {
      allowanceId: hex,
      allowance: signedText(row!, device.publicKey),
      amountKobo,
      maxPaymentKobo,
      expiresAt: expiresAt.toISOString(),
    };
  });
}

export async function getAllowance(allowanceIdHex: string, tx?: Tx): Promise<AllowanceRow | null> {
  if (!/^[0-9a-f]{32}$/.test(allowanceIdHex)) return null;
  const [row] = await getDb(tx)
    .select()
    .from(allowances)
    .where(eq(allowances.id, fromHex(allowanceIdHex)))
    .limit(1);
  return row ?? null;
}

/** Adds to the running settled total inside the settlement transaction; returns the new total. */
export async function addSettled(
  allowanceIdHex: string,
  amountKobo: number,
  tx: Tx,
): Promise<number> {
  const [row] = await tx
    .update(allowances)
    .set({ settledKobo: sql`${allowances.settledKobo} + ${amountKobo}` })
    .where(eq(allowances.id, fromHex(allowanceIdHex)))
    .returning({ settledKobo: allowances.settledKobo });
  return row!.settledKobo;
}

/** `reserved −R, wallet +R` for what's left, once. Caller holds the row lock. */
async function release(tx: Tx, row: AllowanceRow, now: Date): Promise<number> {
  const amount = Math.max(0, row.amountKobo - row.settledKobo);
  const hex = toHex(row.id);
  if (amount > 0) {
    await postJournal(
      "allowance_release",
      hex,
      [
        { accountId: await userAccount(row.userId, "offline_reserved", tx), amountKobo: -amount },
        { accountId: await userAccount(row.userId, "wallet", tx), amountKobo: amount },
      ],
      { tx, meta: { allowanceId: hex } },
    );
  }
  await tx
    .update(allowances)
    .set({ releasedKobo: amount, releasedAt: now })
    .where(eq(allowances.id, row.id));
  return amount;
}

/**
 * Settle the phone's spent log, then close: closing_seq = highest seq settled, and the rest
 * goes back to the wallet. Idempotent: a second close returns the stored amounts.
 */
export async function closeAllowance(
  userId: string,
  allowanceIdHex: string,
  tokens: string[],
  now: Date = new Date(),
): Promise<CloseResult> {
  const existing = await getAllowance(allowanceIdHex);
  if (!existing || existing.userId !== userId) throw new ApiError("not_found", 404);

  const results: SettleResult[] = tokens.length ? await settleTokens(tokens, { userId }, now) : [];

  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(allowances)
      .where(eq(allowances.id, existing.id))
      .for("update");
    if (row!.closedAt !== null || row!.releasedAt !== null) {
      return {
        releasedKobo: row!.releasedKobo ?? 0,
        settledKobo: row!.settledKobo,
        results,
      };
    }
    const closingSeq = await highestSettledSeq(tx, row!.id);
    await tx
      .update(allowances)
      .set({ closedAt: now, closingSeq })
      .where(eq(allowances.id, row!.id));
    const releasedKobo = await release(tx, row!, now);
    return { releasedKobo, settledKobo: row!.settledKobo, results };
  });
}

async function highestSettledSeq(tx: Tx, allowanceId: Uint8Array): Promise<number> {
  const [row] = await tx.execute<{ max: number | null }>(
    sql`select max(seq) as max from (
          select seq from payment_tokens where allowance_id = ${allowanceId}
          union all
          select seq from conflicting_tokens where allowance_id = ${allowanceId}
        ) s`,
  );
  return Number(row?.max ?? 0);
}

/** The open allowance on this device, with its signed text, or null. */
export async function currentAllowance(
  userId: string,
  deviceId: string,
  now: Date = new Date(),
): Promise<{
  allowanceId: string;
  allowance: string;
  amountKobo: number;
  settledKobo: number;
  expiresAt: string;
} | null> {
  return getDb().transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(allowances)
      .where(and(eq(allowances.deviceId, deviceId), eq(allowances.userId, userId)))
      .orderBy(desc(allowances.issuedAt));
    const row = rows.find((r) => isOpen(r, now));
    if (!row) return null;
    return {
      allowanceId: toHex(row.id),
      allowance: signedText(row, await deviceKey(tx, deviceId)),
      amountKobo: row.amountKobo,
      settledKobo: row.settledKobo,
      expiresAt: row.expiresAt.toISOString(),
    };
  });
}

/** Release cron: allowances not closed or released, past expiry + 7 days. */
export async function releaseExpired(now: Date = new Date()): Promise<{ released: number }> {
  const cutoff = new Date(now.getTime() - GRACE_MS);
  const due = await getDb()
    .select({ id: allowances.id })
    .from(allowances)
    .where(
      and(
        isNull(allowances.closedAt),
        isNull(allowances.releasedAt),
        lt(allowances.expiresAt, cutoff),
      ),
    );
  let released = 0;
  for (const { id } of due) {
    await getDb().transaction(async (tx) => {
      const [row] = await tx.select().from(allowances).where(eq(allowances.id, id)).for("update");
      if (!row || row.closedAt !== null || row.releasedAt !== null) return;
      await release(tx, row, now);
      released++;
    });
  }
  return { released };
}

export async function openAllowanceSummary(
  userId: string,
  now: Date = new Date(),
): Promise<
  {
    allowanceId: string;
    deviceId: string;
    amountKobo: number;
    settledKobo: number;
    expiresAt: string;
  }[]
> {
  const rows = await getDb()
    .select()
    .from(allowances)
    .where(
      and(
        eq(allowances.userId, userId),
        isNull(allowances.closedAt),
        isNull(allowances.releasedAt),
      ),
    );
  return rows
    .filter((row) => isOpen(row, now))
    .map((row) => ({
      allowanceId: toHex(row.id),
      deviceId: row.deviceId,
      amountKobo: row.amountKobo,
      settledKobo: row.settledKobo,
      expiresAt: row.expiresAt.toISOString(),
    }));
}

/** DATA_MODEL.md §4: settled_kobo equals the sum of the allowance's tokens. For tests and checks. */
export async function allowanceCheck(tx?: Tx): Promise<string[]> {
  const rows = await getDb(tx).execute<{ id: string; settled: string; tokens: string }>(
    sql`select encode(a.id, 'hex') as id, a.settled_kobo as settled,
          coalesce((select sum(amount_kobo) from payment_tokens p where p.allowance_id = a.id), 0)
        + coalesce((select sum(amount_kobo) from conflicting_tokens c where c.allowance_id = a.id), 0) as tokens
        from allowances a`,
  );
  return rows
    .filter((r) => Number(r.settled) !== Number(r.tokens))
    .map((r) => `allowance ${r.id}: settled_kobo ${r.settled} but tokens sum to ${r.tokens}`);
}
