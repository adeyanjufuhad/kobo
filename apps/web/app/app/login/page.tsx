"use client";
import { normalisePhone } from "@kobo/shared/phone";
import Link from "next/link";
import { useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Button } from "../../../components/ui/Button";
import { PinPad } from "../../../components/ui/PinPad";
import { Brand } from "../../../components/wallet/AppHeader";
import { api, ApiError } from "../../../lib/api";
import { signIn } from "../../../lib/session";

export default function LoginPage() {
  const [phone, setPhone] = useState("");
  const [step, setStep] = useState<"phone" | "pin">("phone");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const login = async (pin: string) => {
    setBusy(true);
    setError("");
    try {
      const auth = await api.login({ phone, pin });
      await signIn(auth, pin);
      // The layout sends a signed-in person to /app, through S3 if this browser has no key.
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.code === "pin_locked") {
        setError("Too many tries. Try again in 15 minutes.");
      } else {
        setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      }
    }
  };

  return (
    <main className="w-page w-account">
      <Brand />
      <h1 className="w-title">Log in to Kobo</h1>
      {error && <Banner tone="danger">{error}</Banner>}
      {step === "phone" ? (
        <form
          className="w-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (normalisePhone(phone)) setStep("pin");
          }}
        >
          <label className="w-field">
            <span className="w-field-label">Phone number</span>
            <span className="w-input-prefix">
              <span aria-hidden="true">+234</span>
              <input
                className="w-input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="803 123 4567"
                autoFocus
                required
              />
            </span>
          </label>
          <div className="w-actions">
            <Button type="submit" disabled={!normalisePhone(phone)}>
              Next
            </Button>
            <Link href="/app/register" className="ui-btn ui-btn--quiet">
              Create an account
            </Link>
          </div>
        </form>
      ) : (
        <section className="w-form">
          <p className="w-field-label">Your PIN</p>
          <PinPad label="Your PIN" disabled={busy} onComplete={(p) => void login(p)} />
          <Button needsData busy={busy} disabled>
            {busy ? "Logging in…" : "Log in"}
          </Button>
          <Button variant="quiet" onClick={() => setStep("phone")}>
            Change number
          </Button>
        </section>
      )}
    </main>
  );
}
