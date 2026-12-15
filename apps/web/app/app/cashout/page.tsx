"use client";
import type { PayoutsListResponse } from "@kobo/shared/api";
import { formatKobo } from "@kobo/shared/money";
import { useEffect, useRef, useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { MoneyText } from "../../../components/ui/MoneyText";
import { StatusPill } from "../../../components/ui/StatusPill";
import { dayLabel } from "../../../components/wallet/copy";
import { TopBar } from "../../../components/wallet/TopBar";
import { useWallet } from "../../../components/wallet/WalletProvider";
import { api, ApiError, type Bank, type Payout, type VendorBank } from "../../../lib/api";
import * as store from "../../../lib/store";

const PAYOUT_PILL = {
  pending: { label: "Pending", tone: "gold" },
  succeeded: { label: "Sent", tone: "green" },
  failed: { label: "Failed, money returned", tone: "red" },
} as const;

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong. Try again.";
}

/** First half of S16: pick a bank, type the number, confirm the name. */
function BankForm({ onSaved }: { onSaved: (b: VendorBank) => void }) {
  const [banks, setBanks] = useState<Bank[]>();
  const [query, setQuery] = useState("");
  const [bank, setBank] = useState<Bank>();
  const [number, setNumber] = useState("");
  const [resolved, setResolved] = useState<VendorBank>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.banks().then(
      (r) => setBanks(r.banks),
      (err: unknown) => setError(errorText(err)),
    );
  }, []);

  const check = async () => {
    if (!bank) return;
    setBusy(true);
    setError("");
    try {
      setResolved(await api.setBank({ bankCode: bank.code, accountNumber: number }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (resolved) {
    return (
      <Card>
        <p className="w-card-text">
          {resolved.accountName ? (
            <>
              Is this you? <strong>{resolved.accountName}</strong>
            </>
          ) : (
            "We couldn't check the name on this account. Make sure the number is right."
          )}
        </p>
        <p className="w-sub">
          {resolved.bankName} ••{resolved.accountNumberLast4}
        </p>
        <div className="w-actions">
          <Button onClick={() => onSaved(resolved)}>Save bank</Button>
          <Button variant="quiet" onClick={() => setResolved(undefined)}>
            That&apos;s not me
          </Button>
        </div>
      </Card>
    );
  }

  const shown = (banks ?? []).filter((b) => b.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <section className="w-form">
      {error && <Banner tone="danger">{error}</Banner>}
      <label className="w-field">
        <span className="w-field-label">Your bank</span>
        <input
          className="w-input"
          value={bank ? bank.name : query}
          placeholder="Search banks"
          onChange={(e) => {
            setBank(undefined);
            setQuery(e.target.value);
          }}
        />
      </label>
      {!bank && (
        <ul className="w-banklist" aria-label="Banks">
          {shown.slice(0, 8).map((b) => (
            <li key={b.code}>
              <button type="button" className="w-bankopt" onClick={() => setBank(b)}>
                {b.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="w-field">
        <span className="w-field-label">Account number</span>
        <input
          className="w-input w-mono"
          inputMode="numeric"
          maxLength={10}
          value={number}
          onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
        />
      </label>
      <Button
        needsData
        busy={busy}
        disabled={!bank || number.length !== 10}
        onClick={() => void check()}
      >
        Check account
      </Button>
    </section>
  );
}

/** S16 */
export default function CashOut() {
  const w = useWallet();
  const [bank, setBank] = useState<VendorBank | null>();
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [limits, setLimits] = useState<PayoutsListResponse["limits"]>();
  const [amount, setAmount] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // One key per attempt, kept until it succeeds, so a retry can't pay twice.
  const key = useRef<{ key: string; amount: number } | null>(null);

  useEffect(() => {
    void store.getCache<VendorBank>("bank").then((b) => setBank(b ?? null));
    api.payouts().then(
      (r) => {
        setPayouts(r.items);
        setLimits(r.limits);
      },
      () => undefined,
    );
  }, []);

  const wallet = w.me?.balances.walletKobo ?? 0;
  const max = limits?.maxKobo ?? null;
  const most = max === null ? wallet : Math.min(wallet, max);
  const kobo = amount === undefined ? most : Number(amount || "0") * 100;

  const cashOut = async () => {
    setBusy(true);
    setError("");
    setDone("");
    if (!key.current || key.current.amount !== kobo)
      key.current = { key: crypto.randomUUID(), amount: kobo };
    try {
      const { payout } = await api.createPayout(kobo, key.current.key);
      key.current = null;
      setPayouts((p) => [payout, ...p.filter((x) => x.id !== payout.id)]);
      setDone(`${formatKobo(payout.amountKobo)} is on its way to ${payout.bankName}.`);
      setAmount(undefined);
      await w.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === "bank_not_set") {
        await store.setCache("bank", undefined);
        setBank(null);
      }
      if (err instanceof ApiError && err.code !== "network") key.current = null;
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="w-page">
      <TopBar title="Cash out" />
      {bank === null ? (
        <BankForm
          onSaved={(b) => {
            void store.setCache("bank", b);
            setBank(b);
          }}
        />
      ) : bank ? (
        <>
          {error && <Banner tone="danger">{error}</Banner>}
          {done && <Banner tone="success">{done}</Banner>}
          <Card>
            <p className="w-eyebrow">Wallet</p>
            <MoneyText kobo={wallet} size="big" />
            <p className="w-sub">
              To {bank.bankName} ••{bank.accountNumberLast4}
            </p>
            <button type="button" className="ui-btn ui-btn--quiet" onClick={() => setBank(null)}>
              Change bank
            </button>
          </Card>
          <label className="w-field">
            <span className="w-field-label">Amount</span>
            <span className="w-input-prefix">
              <span aria-hidden="true">₦</span>
              <input
                className="w-input"
                inputMode="numeric"
                value={amount ?? String(Math.floor(most / 100))}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))}
              />
            </span>
          </label>
          {limits && max !== null && (
            <p className="w-sub">
              Kobo is in test mode, so each cash-out is {formatKobo(limits.minKobo)} to{" "}
              {formatKobo(max)}.
            </p>
          )}
          <div className="w-actions">
            <Button
              needsData
              busy={busy}
              disabled={kobo <= 0 || kobo > most || w.user.frozen}
              onClick={() => void cashOut()}
            >
              Cash out {formatKobo(kobo)}
            </Button>
          </div>
        </>
      ) : null}

      {payouts.length > 0 && (
        <section className="w-section">
          <h2 className="w-eyebrow">Cash-outs</h2>
          <ul className="w-txlist">
            {payouts.map((p) => (
              <li key={p.id} className="w-tx">
                <span className="w-tx-main">
                  <span className="w-tx-title">
                    {p.bankName} ••{p.accountNumberLast4}
                  </span>
                  <span className="w-tx-time">{dayLabel(Date.parse(p.createdAt))}</span>
                </span>
                <span className="w-tx-end">
                  <MoneyText kobo={p.amountKobo} />
                  <StatusPill tone={PAYOUT_PILL[p.status].tone}>
                    {PAYOUT_PILL[p.status].label}
                  </StatusPill>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
