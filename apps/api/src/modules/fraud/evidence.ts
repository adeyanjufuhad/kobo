// AI_LAYER.md §5.2: the evidence for one case, gathered in code. It goes to the admin page and
// (as text) to the review model, so it holds no phone or matric numbers, no names of the payer
// and no token text (SEC-2). Vendors are named by their business name: that's public.
import { decodeToken, fromHex, toHex } from "@kobo/engine";
import type { EvidencePayment, FraudEvidence } from "@kobo/shared/api";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "../../db/client";
import { allowances } from "../allowances/schema";
import { devices, users } from "../auth/schema";
import { accounts, journals, postings } from "../ledger/schema";
import type { FraudEvent } from "./index";
import { fraudCases } from "./schema";

const DAY_MS = 86_400_000;
const RECENT_LIMIT = 20;
const days = (from: Date, to: Date) =>
  Math.round(((to.getTime() - from.getTime()) / DAY_MS) * 10) / 10;

export async function gatherEvidence(
  e: FraudEvent,
  now: Date = new Date(),
): Promise<FraudEvidence> {
  const db = getDb();
  const texts = e.tokens[0] === e.tokens[1] ? [e.tokens[0]] : [...e.tokens];
  const decoded = texts.map((t) => decodeToken(t));

  const vendorIds = [...new Set(decoded.map((d) => d.vendorId))];
  const vendors = await db
    .select({ id: users.id, name: users.name, businessName: users.businessName })
    .from(users)
    .where(inArray(users.id, vendorIds));
  const vendorName = (id: string) => {
    const v = vendors.find((row) => row.id === id);
    return v ? (v.businessName ?? v.name) : "Unknown vendor";
  };

  const payments: EvidencePayment[] = decoded.map((d, i) => ({
    seq: d.seq,
    amountKobo: d.amountKobo,
    cumulativeKobo: d.cumulativeKobo,
    vendorName: vendorName(d.vendorId),
    at: new Date(d.createdAt * 1000).toISOString(),
    settledFirst: i === 0,
  }));

  const [allowance] = await db
    .select({
      amountKobo: allowances.amountKobo,
      maxPaymentKobo: allowances.maxPaymentKobo,
      issuedAt: allowances.issuedAt,
      expiresAt: allowances.expiresAt,
      closedAt: allowances.closedAt,
      closingSeq: allowances.closingSeq,
      deviceCreatedAt: devices.createdAt,
    })
    .from(allowances)
    .leftJoin(devices, eq(devices.id, allowances.deviceId))
    .where(eq(allowances.id, fromHex(e.allowanceId)))
    .limit(1);
  // Settlement only reports allowances it found, but the tokens carry the same facts.
  const signed = decoded[0]!.allowance;

  const [payer] = await db
    .select({ role: users.role, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, e.payerId))
    .limit(1);
  const [deviceCount] = await db
    .select({ n: count() })
    .from(devices)
    .where(eq(devices.userId, e.payerId));
  const [pastCases] = await db
    .select({ n: count() })
    .from(fraudCases)
    .where(
      and(eq(fraudCases.payerId, e.payerId), ne(fraudCases.allowanceId, fromHex(e.allowanceId))),
    );

  const recent = await db
    .select({ kind: journals.kind, amountKobo: postings.amountKobo, at: journals.createdAt })
    .from(postings)
    .innerJoin(accounts, eq(accounts.id, postings.accountId))
    .innerJoin(journals, eq(journals.id, postings.journalId))
    .where(eq(accounts.ownerId, e.payerId))
    .orderBy(desc(journals.createdAt), desc(postings.id))
    .limit(RECENT_LIMIT);

  const [a, b] = decoded;
  return {
    kind: e.kind,
    payments,
    allowance: {
      amountKobo: allowance?.amountKobo ?? signed.amountKobo,
      maxPaymentKobo: allowance?.maxPaymentKobo ?? signed.maxPaymentKobo,
      issuedAt: (allowance?.issuedAt ?? new Date(signed.issuedAt * 1000)).toISOString(),
      expiresAt: (allowance?.expiresAt ?? new Date(signed.expiresAt * 1000)).toISOString(),
      closedAt: allowance?.closedAt?.toISOString() ?? null,
      closingSeq: allowance?.closingSeq ?? null,
      deviceAgeDays: allowance?.deviceCreatedAt ? days(allowance.deviceCreatedAt, now) : null,
    },
    cover: { fromWalletKobo: e.coveredFromWalletKobo, fromLossKobo: e.coveredFromLossKobo },
    payer: {
      role: payer?.role ?? "student",
      accountAgeDays: payer ? days(payer.createdAt, now) : 0,
      devices: deviceCount?.n ?? 0,
      pastCases: pastCases?.n ?? 0,
      recent: recent.map((r) => ({
        kind: r.kind,
        amountKobo: r.amountKobo,
        at: r.at.toISOString(),
      })),
    },
    hints: {
      sameDeviceKey:
        !!a && !!b
          ? toHex(a.allowance.devicePublicKey) === toHex(b.allowance.devicePublicKey)
          : true,
      secondsBetweenTokens: a && b ? Math.abs(b.createdAt - a.createdAt) : 0,
      differentVendors: !!a && !!b && a.vendorId !== b.vendorId,
      sameRequest: !!a && !!b && toHex(a.requestId) === toHex(b.requestId),
    },
  };
}
