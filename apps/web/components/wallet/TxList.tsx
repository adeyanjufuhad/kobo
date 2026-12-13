"use client";
import { BankIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "../ui/Icon";
import { MoneyText } from "../ui/MoneyText";
import { StatusPill, type PillTone } from "../ui/StatusPill";
import { dayLabel, timeOfDay } from "./copy";

export interface TxRow {
  id: string;
  title: string;
  amountKobo: number;
  direction: "in" | "out";
  status: { label: string; tone: PillTone };
  /** Milliseconds. */
  at: number;
  /** Plain words for the detail sheet. */
  explain?: string;
  /** What the receipt shows besides the above. */
  receipt?: ReceiptInfo;
}

export interface ReceiptInfo {
  /** "Payment received", "Top-up"… */
  type: string;
  /** The other side, when there is one. */
  party?: { label: "From" | "To"; name: string };
  method: string;
  /** A vendor's received payment: Kobo's fee, already taken from amountKobo. */
  feeKobo?: number;
  reference: { label: string; value: string };
}

function Row({ row, onSelect }: { row: TxRow; onSelect?: (r: TxRow) => void }) {
  const body = (
    <>
      <span className={`w-tx-ic ${row.direction === "in" ? "in" : ""}`} aria-hidden="true">
        <Icon icon={row.direction === "in" ? BankIcon : Tick02Icon} size={16} strokeWidth={2.2} />
      </span>
      <span className="w-tx-main">
        <span className="w-tx-title">{row.title}</span>
        <span className="w-tx-time">{timeOfDay(row.at)}</span>
      </span>
      <span className={`w-tx-amount ${row.direction === "in" ? "is-in" : ""}`}>
        {row.direction === "in" ? "+" : ""}
        <MoneyText kobo={row.amountKobo} />
      </span>
      <span className="w-tx-pill">
        <StatusPill tone={row.status.tone}>{row.status.label}</StatusPill>
      </span>
    </>
  );
  return (
    <li>
      {onSelect ? (
        <button type="button" className="w-tx" onClick={() => onSelect(row)}>
          {body}
        </button>
      ) : (
        <div className="w-tx">{body}</div>
      )}
    </li>
  );
}

/** A list of money moves. `grouped` puts them under day headings (S10). */
export function TxList({
  rows,
  grouped = false,
  onSelect,
  empty,
}: {
  rows: TxRow[];
  grouped?: boolean;
  onSelect?: (r: TxRow) => void;
  empty?: string;
}) {
  if (rows.length === 0) return empty ? <p className="w-empty">{empty}</p> : null;
  if (!grouped) {
    return (
      <ul className="w-txlist">
        {rows.map((r) => (
          <Row key={r.id} row={r} onSelect={onSelect} />
        ))}
      </ul>
    );
  }
  const groups = new Map<string, TxRow[]>();
  for (const r of rows) {
    const k = dayLabel(r.at);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return (
    <>
      {[...groups].map(([day, items]) => (
        <section key={day} className="w-txgroup">
          <h2 className="w-eyebrow">{day}</h2>
          <ul className="w-txlist">
            {items.map((r) => (
              <Row key={r.id} row={r} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
