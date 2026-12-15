"use client";
import { MAX_CARD_TOPUP_KOBO, MIN_CARD_TOPUP_KOBO } from "@kobo/shared/api";
import { formatKobo } from "@kobo/shared/money";
import { useState } from "react";
import { api, ApiError } from "../../lib/api";
import { Banner } from "../ui/Banner";
import { Button } from "../ui/Button";

const CHIPS = [50_000, 100_000, 200_000, 500_000];
const PENDING = "kobo.cardTopup";

/** What the wallet held before leaving to pay, so coming back can show what arrived. */
export function takePendingTopup(): number | undefined {
  try {
    const raw = sessionStorage.getItem(PENDING);
    sessionStorage.removeItem(PENDING);
    const n = raw === null ? NaN : Number(raw);
    return Number.isSafeInteger(n) ? n : undefined;
  } catch {
    return undefined;
  }
}

/** Pick an amount, then pay on Novac's own page. Kobo never sees the card. */
export function CardTopup({
  walletKobo,
  frozen,
  go = (url) => window.location.assign(url),
}: {
  walletKobo: number | undefined;
  frozen: boolean;
  go?: (url: string) => void;
}) {
  const [amount, setAmount] = useState(100_000);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const valid = amount >= MIN_CARD_TOPUP_KOBO && amount <= MAX_CARD_TOPUP_KOBO;

  const pay = async () => {
    setBusy(true);
    setError("");
    try {
      const { checkoutUrl } = await api.cardTopup(amount);
      try {
        if (walletKobo !== undefined) sessionStorage.setItem(PENDING, String(walletKobo));
      } catch {
        // Private mode: the balance still updates, only the "added" line is lost.
      }
      go(checkoutUrl);
    } catch (err) {
      setBusy(false);
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    }
  };

  return (
    <section className="w-form" aria-label="Pay with a card">
      <p className="w-eyebrow">Pay with a card</p>
      {error && <Banner tone="danger">{error}</Banner>}
      <fieldset className="w-chips">
        <legend className="w-field-label">How much?</legend>
        {CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            className={`w-chip ${amount === c && !custom ? "is-on" : ""}`}
            aria-pressed={amount === c && !custom}
            onClick={() => {
              setCustom("");
              setAmount(c);
            }}
          >
            {formatKobo(c)}
          </button>
        ))}
      </fieldset>
      <label className="w-field">
        <span className="w-field-label">Other amount</span>
        <span className="w-input-prefix">
          <span aria-hidden="true">₦</span>
          <input
            className="w-input"
            inputMode="numeric"
            value={custom}
            placeholder="1000"
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
              setCustom(digits);
              setAmount(digits ? Number(digits) * 100 : 100_000);
            }}
          />
        </span>
      </label>
      {!valid && (
        <p className="w-line w-line--warn">
          Choose between {formatKobo(MIN_CARD_TOPUP_KOBO)} and {formatKobo(MAX_CARD_TOPUP_KOBO)}.
        </p>
      )}
      <div className="w-actions">
        <Button needsData busy={busy} disabled={!valid || frozen} onClick={() => void pay()}>
          {busy ? "Opening Novac" : `Top up ${formatKobo(valid ? amount : 0)}`}
        </Button>
      </div>
      <p className="w-line">You&apos;ll pay on Novac&apos;s secure page, then come back here.</p>
      <p className="w-line">This is real money. Kobo is a small pilot, so start small.</p>
    </section>
  );
}
