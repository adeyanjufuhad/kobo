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
  }));
}

const KIND_TITLES: Partial<Record<Transaction["kind"], string>> = {
  topup: "Top up",
  allowance_issue: "Offline money loaded",
  allowance_release: "Offline money returned",
  payout: "Cash out",
  payout_failed: "Cash out failed, money returned",
  fraud_cover: "Kobo cover",
};

const KIND_EXPLAIN: Partial<Record<Transaction["kind"], string>> = {
  topup: "Money you sent to your Kobo account.",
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
  }));
}
