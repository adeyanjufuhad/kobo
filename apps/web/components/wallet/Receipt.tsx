"use client";
import { formatKobo } from "@kobo/shared/money";
import Image from "next/image";
import { useState } from "react";
import { Dialog } from "../ui/Dialog";
import { StatusPill } from "../ui/StatusPill";
import type { TxRow } from "./TxList";

const lagos = (ms: number, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", ...opts }).format(new Date(ms));

const fullDate = (ms: number) =>
  lagos(ms, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fullTime = (ms: number) =>
  `${lagos(ms, { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toLowerCase()}`)} WAT`;

/** The text a person shares or copies: the same facts as the receipt, one per line. */
export function receiptText(row: TxRow): string {
  const r = row.receipt;
  const sign = row.direction === "in" ? "+" : "−";
  const lines = [
    "Kobo transaction receipt",
    `${r?.type ?? row.title}: ${sign}${formatKobo(row.amountKobo)}`,
    `Status: ${row.status.label}`,
  ];
  if (r?.party) lines.push(`${r.party.label}: ${r.party.name}`);
  if (r?.feeKobo) {
    lines.push(`Amount paid: ${formatKobo(row.amountKobo + r.feeKobo)}`);
    lines.push(`Kobo fee: ${formatKobo(r.feeKobo)}`);
  }
  if (r) lines.push(`Method: ${r.method}`);
  lines.push(`Date: ${fullDate(row.at)}, ${fullTime(row.at)}`);
  if (r) lines.push(`${r.reference.label}: ${r.reference.value}`);
  return lines.join("\n");
}

/** S10 detail: a bank-style receipt for one activity row (a sheet on phones). */
export function Receipt({ row, onClose }: { row: TxRow | undefined; onClose: () => void }) {
  const [copied, setCopied] = useState<"ref" | "receipt">();

  async function share(r: TxRow) {
    const text = receiptText(r);
    try {
      if (navigator.share) {
        await navigator.share({ title: "Kobo receipt", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied("receipt");
    } catch {
      // The person closed the share sheet: nothing to do.
    }
  }

  async function copyRef(value: string) {
    try {
      await navigator.clipboard.writeText(value.replace(/\s/g, ""));
      setCopied("ref");
    } catch {
      // Clipboard blocked: the reference is still on screen to read out.
    }
  }

  const r = row?.receipt;
  const fee = r?.feeKobo ?? 0;
  return (
    <Dialog
      open={!!row}
      label="Transaction receipt"
      className="w-receipt"
      cancelLabel="Close"
      confirmLabel={copied === "receipt" ? "Copied" : "Share receipt"}
      onConfirm={() => row && void share(row)}
      onCancel={() => {
        setCopied(undefined);
        onClose();
      }}
    >
      {row && (
        <article className="w-rcpt" data-testid="receipt">
          <header className="w-rcpt-head">
            <span className="w-rcpt-brand">
              <Image src="/brand/kobo-logo.png" alt="" width={28} height={28} />
              <span>
                <b>Kobo</b>
                <small>Transaction receipt</small>
              </span>
            </span>
            <StatusPill tone={row.status.tone}>{row.status.label}</StatusPill>
          </header>

          <div className="w-rcpt-hero">
            <span className="w-rcpt-type">{r?.type ?? row.title}</span>
            <strong className={`w-rcpt-amount w-mono ${row.direction === "in" ? "is-in" : ""}`}>
              {row.direction === "in" ? "+" : "−"}
              {formatKobo(row.amountKobo)}
            </strong>
            <span className="w-rcpt-when">
              {fullDate(row.at)} · {fullTime(row.at)}
            </span>
          </div>

          <div className="w-rcpt-tear" aria-hidden="true" />

          <dl className="w-rcpt-rows">
            {r?.party && (
              <div>
                <dt>{r.party.label}</dt>
                <dd>{r.party.name}</dd>
              </div>
            )}
            {r && (
              <div>
                <dt>Method</dt>
                <dd>{r.method}</dd>
              </div>
            )}
            {fee > 0 ? (
              <>
                <div>
                  <dt>Amount paid</dt>
                  <dd className="w-mono">{formatKobo(row.amountKobo + fee)}</dd>
                </div>
                <div>
                  <dt>Kobo fee (0.5%)</dt>
                  <dd className="w-mono">−{formatKobo(fee)}</dd>
                </div>
                <div className="is-total">
                  <dt>You received</dt>
                  <dd className="w-mono">{formatKobo(row.amountKobo)}</dd>
                </div>
              </>
            ) : (
              <div className="is-total">
                <dt>Amount</dt>
                <dd className="w-mono">{formatKobo(row.amountKobo)}</dd>
              </div>
            )}
            <div>
              <dt>Date</dt>
              <dd>{lagos(row.at, { day: "numeric", month: "short", year: "numeric" })}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{fullTime(row.at)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{row.status.label}</dd>
            </div>
            {r && (
              <div className="is-ref">
                <dt>{r.reference.label}</dt>
                <dd>
                  <span className="w-mono">{r.reference.value}</span>
                  <button
                    type="button"
                    className="w-rcpt-copy"
                    onClick={() => void copyRef(r.reference.value)}
                  >
                    {copied === "ref" ? "Copied" : "Copy"}
                  </button>
                </dd>
              </div>
            )}
          </dl>

          {row.explain && <p className="w-rcpt-note">{row.explain}</p>}
          <footer className="w-rcpt-foot">
            Kobo · the offline campus wallet. Keep this receipt for your records.
          </footer>
        </article>
      )}
    </Dialog>
  );
}
