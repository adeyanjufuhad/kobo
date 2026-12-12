"use client";
// DEMO.md §4, demo builds only (next.config.ts makes page.demo.tsx a page when NEXT_PUBLIC_DEMO=1). A real phone can't copy its payer state, so this laptop profile
// plays the cheater: it takes the open allowance on this browser, signs seq N for one vendor,
// rolls the state back and signs seq N again for another. Nothing is saved, so both tokens
// carry the same seq and the server catches the second one at sync.
import { createPaymentToken, decodeRequest } from "@kobo/engine";
import { formatKobo } from "@kobo/shared/money";
import { useState } from "react";
import "../../app/wallet.css";
import { QrShow } from "../../../components/wallet/QrShow";
import { nowSeconds } from "../../../lib/device";
import * as store from "../../../lib/store";

interface Made {
  token: string;
  vendorName: string;
  amountKobo: number;
}

export function Cheat() {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [made, setMade] = useState<Made[]>([]);
  const [error, setError] = useState("");

  const make = async () => {
    setError("");
    setMade([]);
    const state = await store.getOpenAllowance();
    const device = await store.getDevice();
    if (!state || !device) {
      setError("No offline money on this browser. Sign in at /app as the cheater and load some.");
      return;
    }
    const out: Made[] = [];
    for (const text of [first.trim(), second.trim()]) {
      let request: ReturnType<typeof decodeRequest>;
      try {
        request = decodeRequest(text);
      } catch {
        setError("Paste two payment request codes from the vendors' Request screens.");
        return;
      }
      const { vendorName, amountKobo } = request;
      // Same starting state both times: that's the cheat.
      const result = createPaymentToken(state, text, device.privateKey, nowSeconds());
      if (!result.ok) {
        setError(`Couldn't sign for ${vendorName}: ${result.error}`);
        return;
      }
      out.push({ token: result.token, vendorName, amountKobo });
    }
    setMade(out);
  };

  return (
    <main className="w-page" style={{ maxWidth: 520, margin: "0 auto" }}>
      <p className="ui-banner ui-banner--warn" role="note">
        Demo tool. It makes a deliberate double spend for the judges; it is not part of Kobo.
      </p>
      <h1 className="w-title">Staged double spend</h1>
      <label className="w-field">
        <span className="w-field-label">First vendor&apos;s request code</span>
        <textarea
          className="w-input w-input--code"
          rows={3}
          value={first}
          onChange={(e) => setFirst(e.target.value)}
          spellCheck={false}
        />
      </label>
      <label className="w-field">
        <span className="w-field-label">Second vendor&apos;s request code</span>
        <textarea
          className="w-input w-input--code"
          rows={3}
          value={second}
          onChange={(e) => setSecond(e.target.value)}
          spellCheck={false}
        />
      </label>
      <button type="button" className="ui-btn ui-btn--primary" onClick={() => void make()}>
        Sign both with the same seq
      </button>
      {error && (
        <p className="ui-banner ui-banner--danger" role="alert">
          {error}
        </p>
      )}
      {made.map((m) => (
        <section key={m.token} className="w-actions">
          <h2 className="w-title">
            For {m.vendorName}: {formatKobo(m.amountKobo)}
          </h2>
          <QrShow
            text={m.token}
            amountKobo={m.amountKobo}
            name={m.vendorName}
            label={`Payment code for ${m.vendorName}`}
          />
        </section>
      ))}
    </main>
  );
}
