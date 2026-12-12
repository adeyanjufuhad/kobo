"use client";
import { formatKobo } from "@kobo/shared/money";
import { create } from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { DEV_TOOLS } from "./devtools";
import { useHoldUpdates } from "./UpdateToast";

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

const BRIGHTNESS_HINT = "kobo-brightness-hint";

interface WakeLock {
  release: () => Promise<void>;
}

/** Keep the screen on while the QR shows; the lock drops when the app is hidden, so take it again. */
function useWakeLock(): void {
  useEffect(() => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<WakeLock> };
    };
    if (!nav.wakeLock) return;
    let lock: WakeLock | undefined;
    let done = false;
    const take = () => {
      if (done || document.visibilityState !== "visible") return;
      nav.wakeLock
        ?.request("screen")
        .then((l) => {
          if (done) void l.release().catch(() => undefined);
          else lock = l;
        })
        .catch(() => undefined);
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

/** "Turn your brightness up", the first time this phone shows a QR. */
function useBrightnessHint(): boolean {
  const [show] = useState(() => {
    try {
      return localStorage.getItem(BRIGHTNESS_HINT) !== "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(BRIGHTNESS_HINT, "1");
    } catch {
      // storage blocked: the hint shows again, which is harmless
    }
  }, []);
  return show;
}

/**
 * A QR in a white card that fills the width up to 360px, quiet zone of 4 modules, amount and
 * name under it. While it shows, the screen stays on and app updates wait (TASK-05 §5).
 */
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
  const brightnessHint = useBrightnessHint();
  useWakeLock();
  useHoldUpdates();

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
      {brightnessHint && <p className="w-qr-hint">Turn your brightness up so it scans fast.</p>}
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
