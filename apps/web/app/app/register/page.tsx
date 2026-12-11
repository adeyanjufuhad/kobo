"use client";
import { normalisePhone } from "@kobo/shared/phone";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Button } from "../../../components/ui/Button";
import { PinPad } from "../../../components/ui/PinPad";
import { Brand } from "../../../components/wallet/AppHeader";
import { api, ApiError } from "../../../lib/api";
import { signIn } from "../../../lib/session";

type Role = "student" | "vendor";

function RegisterForm() {
  const params = useSearchParams();
  const [role, setRole] = useState<Role>(params.get("role") === "vendor" ? "vendor" : "student");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [matric, setMatric] = useState("");
  const [business, setBusiness] = useState("");
  const [pin, setPin] = useState("");
  const [step, setStep] = useState<"details" | "pin" | "repeat">("details");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const detailsOk =
    name.trim().length >= 2 &&
    normalisePhone(phone) !== null &&
    (role === "student" || business.trim().length >= 2);

  const submit = async (repeat: string) => {
    if (repeat !== pin) {
      setError("The PINs don't match.");
      setPin("");
      setStep("pin");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const auth = await api.register({
        name: name.trim(),
        phone,
        matric: role === "student" && matric.trim() ? matric.trim() : null,
        pin: repeat,
        role,
        businessName: role === "vendor" ? business.trim() : null,
      });
      await signIn(auth, repeat);
      // The layout sees the session and runs device setup (S3).
    } catch (err) {
      setPin("");
      setStep(err instanceof ApiError && err.code === "invalid_input" ? "details" : "pin");
      setError(
        err instanceof ApiError && err.code === "phone_taken"
          ? "That number already has an account. Log in instead."
          : err instanceof ApiError
            ? err.message
            : "Something went wrong. Try again.",
      );
      setBusy(false);
    }
  };

  return (
    <main className="w-page w-account">
      <Brand />
      <h1 className="w-title">Create your Kobo account</h1>
      {error && <Banner tone="danger">{error}</Banner>}

      {step === "details" && (
        <form
          className="w-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (detailsOk) {
              setError("");
              setStep("pin");
            }
          }}
        >
          <div className="w-roles" role="radiogroup" aria-label="I am">
            {(["student", "vendor"] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={role === r}
                className={`w-role ${role === r ? "is-on" : ""}`}
                onClick={() => setRole(r)}
              >
                {r === "student" ? "I'm a student" : "I'm a vendor"}
              </button>
            ))}
          </div>
          <label className="w-field">
            <span className="w-field-label">Your name</span>
            <input
              className="w-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              maxLength={60}
              required
            />
          </label>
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
                required
              />
            </span>
          </label>
          {role === "student" ? (
            <label className="w-field">
              <span className="w-field-label">Matric number (optional)</span>
              <input
                className="w-input"
                value={matric}
                onChange={(e) => setMatric(e.target.value)}
                autoCapitalize="characters"
              />
            </label>
          ) : (
            <label className="w-field">
              <span className="w-field-label">Business name</span>
              <input
                className="w-input"
                value={business}
                onChange={(e) => setBusiness(e.target.value)}
                maxLength={40}
                required
              />
            </label>
          )}
          <div className="w-actions">
            <Button type="submit" disabled={!detailsOk}>
              Next
            </Button>
            <Link href="/app/login" className="ui-btn ui-btn--quiet">
              I have an account
            </Link>
          </div>
        </form>
      )}

      {step === "pin" && (
        <section className="w-form">
          <p className="w-field-label">Choose a 4-digit PIN</p>
          <PinPad
            label="Choose a 4-digit PIN"
            onComplete={(p) => {
              setPin(p);
              setError("");
              setStep("repeat");
            }}
          />
          <Button variant="quiet" onClick={() => setStep("details")}>
            Back
          </Button>
        </section>
      )}

      {step === "repeat" && (
        <section className="w-form">
          <p className="w-field-label">Repeat PIN</p>
          <PinPad label="Repeat PIN" disabled={busy} onComplete={(p) => void submit(p)} />
          <Button needsData busy={busy} disabled>
            {busy ? "Creating account…" : "Create account"}
          </Button>
        </section>
      )}
    </main>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
