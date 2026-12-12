"use client";
import { formatKobo } from "@kobo/shared/money";
import { useEffect, useState } from "react";
import { noteInstallMoment } from "./InstallPrompt";

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** One short "paid" tone. Feedback, so it plays even with reduced motion (DESIGN.md §7). */
function chime(): void {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
    osc.onended = () => void ctx.close();
  } catch {
    // No sound is fine.
  }
}

/** Vendor success: full-screen green, check draws in, amount counts up, tone, buzz. */
export function PaidScreen({
  amountKobo,
  line,
  onNext,
}: {
  amountKobo: number;
  line: string;
  onNext: () => void;
}) {
  const [shown, setShown] = useState(() => (reducedMotion() ? amountKobo : 0));

  useEffect(() => {
    noteInstallMoment();
    chime();
    navigator.vibrate?.(200);
    if (reducedMotion()) return;
    const start = performance.now();
    let frame = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 300);
      // Whole naira while counting, the exact amount at the end.
      setShown(p < 1 ? Math.round((amountKobo * p) / 100) * 100 : amountKobo);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [amountKobo]);

  return (
    <section className="w-paid ui-band" role="status" aria-label={`Paid ${formatKobo(amountKobo)}`}>
      <span className="w-paid-mark" aria-hidden="true">
        <svg className="w-paid-check" viewBox="0 0 52 52">
          <circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" strokeWidth="3" />
          <path
            d="M15 27l7 7 15-16"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <p className="w-paid-label">Paid</p>
      <p className="ui-money w-paid-amount">{formatKobo(shown)}</p>
      <p className="w-paid-line">{line}</p>
      <button type="button" className="ui-btn ui-btn--onGreen" onClick={onNext} autoFocus>
        Next customer
      </button>
    </section>
  );
}
