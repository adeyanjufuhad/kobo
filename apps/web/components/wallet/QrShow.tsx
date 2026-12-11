"use client";
import { formatKobo } from "@kobo/shared/money";
import { create } from "qrcode";
import { useMemo, useState } from "react";
import { DEV_TOOLS } from "./devtools";

const QUIET = 4;

/** Path data for the dark modules, built in React so no HTML string is injected (SECURITY.md T13). */
function qrPath(text: string): { size: number; d: string } {
  const { modules } = create(text, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let d = "";
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!modules.get(y, x)) {
        x++;
        continue;
      }
      const start = x;
      while (x < n && modules.get(y, x)) x++;
      d += `M${start + QUIET} ${y + QUIET}h${x - start}v1h${start - x}z`;
    }
  }
  return { size: n + QUIET * 2, d };
}

/** A QR in a white card, ≥ 280px, quiet zone of 4 modules, amount and name under it. */
export function QrShow({
  text,
  amountKobo,
  name,
  label,
}: {
  text: string;
  amountKobo?: number;
  name?: string;
  label: string;
}) {
  const { size, d } = useMemo(() => qrPath(text), [text]);
  const [copied, setCopied] = useState(false);

  return (
    <figure className="w-qr" data-qr={text}>
      <svg
        className="w-qr-code"
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={label}
        shapeRendering="crispEdges"
      >
        <rect width={size} height={size} fill="var(--white)" />
        <path d={d} fill="var(--ink)" />
      </svg>
      {(amountKobo !== undefined || name) && (
        <figcaption className="w-qr-caption">
          {amountKobo !== undefined && (
            <span className="ui-money ui-money--big">{formatKobo(amountKobo)}</span>
          )}
          {name && <span className="w-qr-name">{name}</span>}
        </figcaption>
      )}
      {DEV_TOOLS && (
        <button
          type="button"
          className="ui-btn ui-btn--quiet"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => setCopied(true));
          }}
        >
          <span key={String(copied)} className="w-swap">
            {copied ? "Copied" : "Copy code"}
          </span>
        </button>
      )}
    </figure>
  );
}
