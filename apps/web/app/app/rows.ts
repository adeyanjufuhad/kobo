// Turn local records and API transactions into list rows with SCREENS.md statuses.
import type { PayerState } from "@kobo/engine";
import type { TxRow } from "../../components/wallet/TxList";
import type { Transaction } from "../../lib/api";
import type { OutboxItem, SentPayment } from "../../lib/store";

export function isSynced(token: string, allowances: PayerState[]): boolean {
  for (const a of allowances) {
    const i = a.spentLog.indexOf(token);
    if (i >= 0) return a.syncedSeqs.includes(i + 1);
  }
  return false;
}

/** The student's own payments, from this phone. */
export function sentRows(sent: SentPayment[], allowances: PayerState[], online: boolean): TxRow[] {
  return sent.map((p) => {
    const synced = isSynced(p.token, allowances);
    return {
      id: p.token,
      title: p.vendorName,
      amountKobo: p.amountKobo,
      direction: "out" as const,
      at: p.at * 1000,
      status: synced
        ? { label: "Settled", tone: "green" as const }
        : online
          ? { label: "Waiting to sync", tone: "gold" as const }
          : { label: "Paid offline", tone: "gold" as const },
      explain: synced
        ? "Kobo has this payment and the vendor has the money."
        : "You paid with offline money. It syncs by itself next time either of you has data.",
      receipt: {
        type: "Offline payment",
        party: { label: "To" as const, name: p.vendorName },
        method: "Offline QR, from your offline money",
        reference: { label: "Payment code", value: shortCode(p.token) },
      },
    };
  });
}

/** The vendor's received payments, from this phone. */
export function receivedRows(outbox: OutboxItem[]): TxRow[] {
  return outbox.map((o) => ({
    id: o.token,
    title: "Kobo payment",
    amountKobo: o.amountKobo,
    direction: "in" as const,
    at: o.receivedAt * 1000,
    status:
      o.status === "settled"
        ? { label: "Settled", tone: "green" as const }
        : o.status === "rejected"
          ? { label: "Failed", tone: "red" as const }
          : { label: "Waiting to sync", tone: "gold" as const },
    explain:
      o.status === "settled"
        ? "The money is in your Kobo wallet."
        : o.status === "rejected"
          ? "Kobo couldn't accept this payment. Contact us if you think it's a mistake."
          : "Saved on this phone. It syncs by itself when you're online.",
    receipt: {
      type: "Payment received",
      method: "Offline QR payment",
      reference: { label: "Payment code", value: shortCode(o.token) },
    },
  }));
}

/** The start of a signed payment code: enough to find it, short enough to read out. */
function shortCode(token: string): string {
  const head = token
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 12)
    .toUpperCase();
  return `${head.slice(0, 4)} ${head.slice(4, 8)} ${head.slice(8, 12)}`;
}

const RECEIPT_TYPE: Record<Transaction["kind"], { in: string; out: string; method: string }> = {
  topup: { in: "Top-up", out: "Top-up reversed", method: "Bank transfer to your Kobo account" },
  allowance_issue: {
    in: "Offline money loaded",
    out: "Offline money loaded",
    method: "From your wallet to this phone",
  },
  allowance_release: {
    in: "Offline money returned",
    out: "Offline money returned",
    method: "From offline money to your wallet",
  },
  settlement: { in: "Payment received", out: "Payment", method: "Offline QR payment" },
  payout: { in: "Cash-out", out: "Cash-out", method: "Bank transfer to your saved bank" },
  payout_failed: {
    in: "Cash-out returned",
    out: "Cash-out returned",
    method: "Bank transfer, reversed",
  },
  fraud_cover: { in: "Kobo cover", out: "Kobo cover", method: "Kobo adjustment" },
};

const KIND_TITLES: Partial<Record<Transaction["kind"], string>> = {
  topup: "Top up",
  allowance_issue: "Offline money loaded",
  allowance_release: "Offline money returned",
  payout: "Cash out",
  payout_failed: "Cash out failed, money returned",
  fraud_cover: "Kobo cover",
};

const KIND_EXPLAIN: Partial<Record<Transaction["kind"], string>> = {
  topup: "Money you added to your wallet.",
  allowance_issue: "Moved from your wallet to offline money on this phone.",
  allowance_release: "Offline money you didn't spend, back in your wallet.",
  settlement: "A payment Kobo has settled.",
  payout: "Sent to your bank.",
  payout_failed: "The bank transfer didn't go through, so the money is back in your wallet.",
};

export function transactionRows(items: Transaction[]): TxRow[] {
  return items.map((t) => ({
    id: t.id,
    title: (t.kind === "settlement" ? t.label : KIND_TITLES[t.kind]) ?? t.label,
    amountKobo: t.amountKobo,
    direction: t.direction,
    at: Date.parse(t.at),
    status:
      t.status === "settled" || t.status === "succeeded"
        ? { label: "Settled", tone: "green" as const }
        : t.status === "failed"
          ? { label: "Failed", tone: "red" as const }
          : { label: "Pending", tone: "gold" as const },
    explain: KIND_EXPLAIN[t.kind],
    receipt: {
      type: RECEIPT_TYPE[t.kind][t.direction],
      party:
        t.kind === "settlement"
          ? { label: t.direction === "in" ? ("From" as const) : ("To" as const), name: t.label }
          : undefined,
      method:
        t.kind === "topup" && t.label === "Card top-up" ? "Card" : RECEIPT_TYPE[t.kind].method,
      feeKobo: t.feeKobo,
      reference: { label: "Reference", value: t.id.toUpperCase() },
    },
  }));
}
