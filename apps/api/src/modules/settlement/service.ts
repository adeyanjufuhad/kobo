// Settlement (PAYMENTS.md §5, §7): re-verify each uploaded token with the engine, pay the vendor
// named inside it minus the fee, and stay correct whatever order, however often and from
// whichever phone tokens arrive. Cheats are caught here: the honest vendor is still paid
// (MONEY-7), the gap is covered from the payer's wallet then fraud_loss, the payer is frozen.
import { SETTLEMENT_GRACE_SECONDS, fromHex, toHex, verifyPaymentToken } from "@kobo/engine";
import type { PaymentStatus, SettleResult, VendorSummary } from "@kobo/shared/api";
import { vendorFeeKobo } from "@kobo/shared/money";
import { createHash } from "node:crypto";
import { and, desc, eq, gte, lt, ne, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { getDb, type Tx } from "../../db/client";
import { issuerPublicKey } from "../../lib/issuer";
import { addSettled } from "../allowances";
import { allowances } from "../allowances/schema";
import { freezeUser, recordSync } from "../auth";
import { devices, users } from "../auth/schema";
import { onFraudDetected, type FraudEvent } from "../fraud";
import { getAccountBalance, postJournal, systemAccount, userAccount } from "../ledger";
import { conflictingTokens, paymentTokens } from "./schema";

const GRACE_MS = SETTLEMENT_GRACE_SECONDS * 1000;
const sha256 = (text: string) => new Uint8Array(createHash("sha256").update(text).digest());

interface Outcome {
  result: SettleResult;
  fraud?: FraudEvent;
}

/**
 * Settles each token in its own transaction, in input order. Any signed-in user may upload any
 * token; money only ever moves to the vendor inside it (MONEY-6). Records the uploader's sync.
 */
export async function settleTokens(
  tokens: string[],
  uploader: { userId: string; pendingCount?: number },
  now: Date = new Date(),
): Promise<SettleResult[]> {
  const results: SettleResult[] = [];
  for (const token of tokens) {
    const { result, fraud } = await settleOne(token, uploader.userId, now);
    results.push(result);
    if (fraud) {
      // After commit, and never allowed to break settlement (PAYMENTS.md §7.4).
      try {
        await onFraudDetected(fraud);
      } catch (err) {
        console.error("[settlement] onFraudDetected failed", err);
      }
    }
  }
  await recordSync(uploader.userId, uploader.pendingCount ?? null);
  return results;
}

async function settleOne(token: string, uploaderId: string, now: Date): Promise<Outcome> {
  const invalid = (reason: string): Outcome => ({ result: { token, status: "invalid", reason } });

  // 1. The engine checks both signatures and the amounts (never our own code).
  const verified = verifyPaymentToken(token, {
    mode: "server",
    issuerPublicKey: issuerPublicKey(),
    now: Math.floor(now.getTime() / 1000),
  });
  if (!verified.ok) return invalid(verified.code);
  const p = verified.payment;
  const hex = p.allowanceId;
  const P = p.amountKobo;
  const fee = vendorFeeKobo(P);
  const hash = sha256(token);

  return getDb().transaction(async (tx): Promise<Outcome> => {
    // 2. The allowance, locked so uploads on the same allowance run one at a time.
    const [allowance] = await tx
      .select()
      .from(allowances)
      .where(eq(allowances.id, fromHex(hex)))
      .for("update");
    if (!allowance || allowance.userId !== p.payerId) return invalid("unknown_allowance");
    const [device] = await tx
      .select({ publicKey: devices.publicKey })
      .from(devices)
      .where(eq(devices.id, allowance.deviceId))
      .limit(1);
    if (!device || toHex(device.publicKey) !== p.devicePublicKey) {
      return invalid("unknown_allowance");
    }
    if (now.getTime() > allowance.expiresAt.getTime() + GRACE_MS) return invalid("too_late");

    const [vendor] = await tx
      .select({
        id: users.id,
        role: users.role,
        name: users.name,
        businessName: users.businessName,
      })
      .from(users)
      .where(eq(users.id, p.vendorId))
      .limit(1);
    if (!vendor || vendor.role !== "vendor") return invalid("wrong_vendor");
    const [payer] = await tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, p.payerId))
      .limit(1);
    const meta = {
      allowanceId: hex,
      seq: p.seq,
      vendorId: vendor.id,
      payerId: p.payerId,
      vendorName: vendor.businessName ?? vendor.name,
      payerName: payer?.name ?? "",
    };

    const accounts = {
      reserved: await userAccount(p.payerId, "offline_reserved", tx),
      payerWallet: await userAccount(p.payerId, "wallet", tx),
      vendorWallet: await userAccount(vendor.id, "wallet", tx),
      fees: await systemAccount("kobo_fees", tx),
    };
    const payLines = [
      { accountId: accounts.reserved, amountKobo: -P },
      { accountId: accounts.vendorWallet, amountKobo: P - fee },
      ...(fee > 0 ? [{ accountId: accounts.fees, amountKobo: fee }] : []),
    ];

    // 3. After close, any seq above closing_seq is a cheat.
    const afterClose =
      (allowance.closedAt !== null || allowance.releasedAt !== null) &&
      p.seq > (allowance.closingSeq ?? 0);

    if (!afterClose) {
      // 4. First token for (allowance, seq) wins the slot.
      const [inserted] = await tx
        .insert(paymentTokens)
        .values({
          allowanceId: fromHex(hex),
          seq: p.seq,
          token,
          tokenHash: hash,
          payerId: p.payerId,
          vendorId: vendor.id,
          amountKobo: P,
          feeKobo: fee,
          createdAtDevice: new Date(p.createdAt * 1000),
          uploadedBy: uploaderId,
          settledAt: now,
        })
        .onConflictDoNothing()
        .returning({ seq: paymentTokens.seq });

      if (inserted) {
        const settled = await addSettled(hex, P, tx);
        // 6. Over the allowance (two branches of seqs): still paid, handled as fraud.
        const over = settled > allowance.amountKobo || allowance.releasedAt !== null;
        await postJournal("settlement", `${hex}:${p.seq}`, payLines, {
          tx,
          meta,
          allowNegative: over ? [accounts.reserved] : [],
        });
        if (!over) {
          return {
            result: { token, status: "settled", allowanceId: hex, seq: p.seq, amountKobo: P },
          };
        }
        const other = await previousToken(tx, hex, p.seq);
        const fraud = await coverAndFreeze(tx, {
          kind: "overspend",
          ref: `${hex}:${p.seq}`,
          need: needCover(allowance, settled, P),
          accounts,
          payerId: p.payerId,
          event: { allowanceId: hex, seq: p.seq, tokens: [other ?? token, token] },
        });
        return { result: { token, status: "double_spend", allowanceId: hex, seq: p.seq }, fraud };
      }

      const [first] = await tx
        .select({ token: paymentTokens.token, tokenHash: paymentTokens.tokenHash })
        .from(paymentTokens)
        .where(and(eq(paymentTokens.allowanceId, fromHex(hex)), eq(paymentTokens.seq, p.seq)))
        .limit(1);
      if (first!.token === token) {
        return { result: { token, status: "duplicate", allowanceId: hex, seq: p.seq } };
      }
      return doubleSpend(tx, {
        kind: "double_spend",
        first: first!,
        token,
        hash,
        hex,
        P,
        p,
        allowance,
        accounts,
        payLines,
        meta,
        vendorId: vendor.id,
      });
    }

    const [last] = await tx
      .select({ token: paymentTokens.token, tokenHash: paymentTokens.tokenHash })
      .from(paymentTokens)
      .where(eq(paymentTokens.allowanceId, fromHex(hex)))
      .orderBy(desc(paymentTokens.seq))
      .limit(1);
    return doubleSpend(tx, {
      kind: "after_close",
      first: last ?? { token, tokenHash: hash },
      token,
      hash,
      hex,
      P,
      p,
      allowance,
      accounts,
      payLines,
      meta,
      vendorId: vendor.id,
    });
  });
}

type Accounts = { reserved: string; payerWallet: string; vendorWallet: string; fees: string };

/**
 * The part of this payment the allowance can't cover: all of it once the allowance has been
 * released, otherwise whatever pushed the settled total past the allowance amount.
 */
function needCover(
  allowance: { amountKobo: number; releasedAt: Date | null },
  settledAfter: number,
  P: number,
): number {
  if (allowance.releasedAt !== null) return P;
  return Math.min(P, Math.max(0, settledAfter - allowance.amountKobo));
}

/** 5. A second, different token: pay its vendor in full, cover the gap, freeze the payer. */
async function doubleSpend(
  tx: Tx,
  c: {
    kind: "double_spend" | "after_close";
    first: { token: string; tokenHash: Uint8Array };
    token: string;
    hash: Uint8Array;
    hex: string;
    P: number;
    p: { seq: number; payerId: string };
    allowance: { amountKobo: number; releasedAt: Date | null };
    accounts: Accounts;
    payLines: { accountId: string; amountKobo: number }[];
    meta: Record<string, unknown>;
    vendorId: string;
  },
): Promise<Outcome> {
  const { hex, p, token } = c;
  const [seen] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(conflictingTokens)
    .where(and(eq(conflictingTokens.allowanceId, fromHex(hex)), eq(conflictingTokens.seq, p.seq)));
  const [inserted] = await tx
    .insert(conflictingTokens)
    .values({
      id: uuidv7(),
      allowanceId: fromHex(hex),
      seq: p.seq,
      token,
      tokenHash: c.hash,
      vendorId: c.vendorId,
      amountKobo: c.P,
      conflictsWith: c.first.tokenHash,
    })
    .onConflictDoNothing()
    .returning({ id: conflictingTokens.id });
  if (!inserted) {
    return { result: { token, status: "duplicate", allowanceId: hex, seq: p.seq } };
  }

  const settled = await addSettled(hex, c.P, tx);
  const ref = `${hex}:${p.seq}:${toHex(c.hash).slice(0, 16)}`;
  await postJournal("settlement_conflict", ref, c.payLines, {
    tx,
    meta: { ...c.meta, kind: c.kind },
    allowNegative: [c.accounts.reserved],
  });
  const fraud = await coverAndFreeze(tx, {
    kind: c.kind,
    ref,
    need: needCover(c.allowance, settled, c.P),
    accounts: c.accounts,
    payerId: p.payerId,
    event: { allowanceId: hex, seq: p.seq, tokens: [c.first.token, token] },
  });
  // onFraudDetected once per (allowance, seq), however many copies turn up.
  return {
    result: { token, status: "double_spend", allowanceId: hex, seq: p.seq },
    fraud: (seen?.n ?? 0) === 0 ? fraud : undefined,
  };
}

/** PAYMENTS.md §7: refill offline_reserved from the payer's wallet, then fraud_loss; freeze. */
async function coverAndFreeze(
  tx: Tx,
  c: {
    kind: FraudEvent["kind"];
    ref: string;
    need: number;
    accounts: Accounts;
    payerId: string;
    event: Pick<FraudEvent, "allowanceId" | "seq" | "tokens">;
  },
): Promise<FraudEvent> {
  let fromWallet = 0;
  let fromLoss = 0;
  if (c.need > 0) {
    const wallet = Math.max(0, await getAccountBalance(c.accounts.payerWallet, tx));
    fromWallet = Math.min(wallet, c.need);
    fromLoss = c.need - fromWallet;
    const lines = [{ accountId: c.accounts.reserved, amountKobo: c.need }];
    if (fromWallet > 0) lines.push({ accountId: c.accounts.payerWallet, amountKobo: -fromWallet });
    if (fromLoss > 0) {
      lines.push({ accountId: await systemAccount("fraud_loss", tx), amountKobo: -fromLoss });
    }
    await postJournal("fraud_cover", c.ref, lines, {
      tx,
      allowNegative: [c.accounts.reserved],
      meta: { payerId: c.payerId, allowanceId: c.event.allowanceId, seq: c.event.seq },
    });
  }
  await freezeUser(c.payerId, c.kind, tx);
  return {
    payerId: c.payerId,
    ...c.event,
    kind: c.kind,
    coveredFromWalletKobo: fromWallet,
    coveredFromLossKobo: fromLoss,
  };
}

/** The settled token just below `seq` (the other branch of an overspend), if any. */
async function previousToken(tx: Tx, hex: string, seq: number): Promise<string | undefined> {
  const [row] = await tx
    .select({ token: paymentTokens.token })
    .from(paymentTokens)
    .where(and(eq(paymentTokens.allowanceId, fromHex(hex)), ne(paymentTokens.seq, seq)))
    .orderBy(desc(paymentTokens.seq))
    .limit(1);
  return row?.token;
}

/** Midnight to midnight in Africa/Lagos (UTC+1, no daylight saving) for a YYYY-MM-DD date. */
export function lagosDay(date: string): { start: Date; end: Date } {
  const [y, m, d] = date.split("-").map(Number);
  const start = new Date(Date.UTC(y!, m! - 1, d!) - 60 * 60 * 1000);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function lagosToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(now);
}

/**
 * PAYMENTS.md §5 "Vendor summary": what this vendor was paid on a Lagos day. pendingKnownKobo
 * is only what we can know: tokens the payer uploaded before the vendor's own phone did.
 */
export async function getVendorSummary(userId: string, date: string): Promise<VendorSummary> {
  const { start, end } = lagosDay(date);
  const db = getDb();
  const tokens = await db
    .select({
      amount: paymentTokens.amountKobo,
      fee: paymentTokens.feeKobo,
      uploadedBy: paymentTokens.uploadedBy,
    })
    .from(paymentTokens)
    .where(
      and(
        eq(paymentTokens.vendorId, userId),
        gte(paymentTokens.settledAt, start),
        lt(paymentTokens.settledAt, end),
      ),
    );
  const conflicts = await db
    .select({ amount: conflictingTokens.amountKobo })
    .from(conflictingTokens)
    .where(
      and(
        eq(conflictingTokens.vendorId, userId),
        gte(conflictingTokens.createdAt, start),
        lt(conflictingTokens.createdAt, end),
      ),
    );
  const all = [
    ...tokens.map((t) => ({ amount: t.amount, fee: t.fee })),
    ...conflicts.map((t) => ({ amount: t.amount, fee: vendorFeeKobo(t.amount) })),
  ];
  const salesKobo = all.reduce((n, t) => n + t.amount, 0);
  const feesKobo = all.reduce((n, t) => n + t.fee, 0);
  return {
    date,
    count: all.length,
    salesKobo,
    feesKobo,
    netKobo: salesKobo - feesKobo,
    pendingKnownKobo: tokens
      .filter((t) => t.uploadedBy !== userId)
      .reduce((n, t) => n + t.amount, 0),
  };
}

/**
 * For the assistant's payment-status tool: `allowanceHex:seq`, only if this user is the payer
 * or the vendor. (Journal ids come once the ledger exposes journal lookups.)
 */
export async function getPaymentStatus(userId: string, ref: string): Promise<PaymentStatus | null> {
  const match = /^([0-9a-f]{32}):(\d+)$/.exec(ref);
  if (!match) return null;
  const [, hex, seqText] = match;
  const db = getDb();
  const [row] = await db
    .select({
      payerId: paymentTokens.payerId,
      vendorId: paymentTokens.vendorId,
      amountKobo: paymentTokens.amountKobo,
      at: paymentTokens.settledAt,
      vendorName: sql<string>`coalesce(${users.businessName}, ${users.name})`,
    })
    .from(paymentTokens)
    .innerJoin(users, eq(users.id, paymentTokens.vendorId))
    .where(
      and(eq(paymentTokens.allowanceId, fromHex(hex!)), eq(paymentTokens.seq, Number(seqText))),
    )
    .limit(1);
  if (!row || (row.payerId !== userId && row.vendorId !== userId)) return null;
  const [conflict] = await db
    .select({ id: conflictingTokens.id })
    .from(conflictingTokens)
    .where(
      and(
        eq(conflictingTokens.allowanceId, fromHex(hex!)),
        eq(conflictingTokens.seq, Number(seqText)),
      ),
    )
    .limit(1);
  return {
    status: conflict ? "double_spend" : "settled",
    amountKobo: row.amountKobo,
    vendorName: row.vendorName,
    at: row.at.toISOString(),
  };
}
