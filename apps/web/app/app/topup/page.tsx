"use client";
import { formatKobo } from "@kobo/shared/money";
import { useEffect, useRef, useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Card } from "../../../components/ui/Card";
import { Skeleton } from "../../../components/ui/Skeleton";
import { TopBar } from "../../../components/wallet/TopBar";
import { useWallet } from "../../../components/wallet/WalletProvider";
import { api, ApiError, type TopupAccount } from "../../../lib/api";
import * as store from "../../../lib/store";

/** S5 */
export default function TopUp() {
  const w = useWallet();
  const [account, setAccount] = useState<TopupAccount>();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [added, setAdded] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const start = useRef<number | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void store.getCache<TopupAccount>("topupAccount").then((a) => {
      if (a && !cancelled) setAccount((cur) => cur ?? a);
    });
    api
      .topupAccount()
      .then(async (a) => {
        if (cancelled) return;
        setAccount(a);
        setError("");
        await store.setCache("topupAccount", a);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Poll every 5s while open; show what arrived since the screen opened.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void w.refresh();
    }, 5000);
    return () => clearInterval(id);
  }, [w]);

  const wallet = w.me?.balances.walletKobo;
  useEffect(() => {
    if (wallet === undefined) return;
    if (start.current === undefined) start.current = wallet;
    else if (wallet > start.current) setAdded(wallet - start.current);
  }, [wallet]);

  return (
    <main className="w-page">
      <TopBar title="Top up" />
      {added > 0 && <Banner tone="success">{formatKobo(added)} added.</Banner>}
      {error && (
        <Banner tone="danger" onRetry={() => setAttempt((a) => a + 1)}>
          {error}
        </Banner>
      )}

      <p className="w-eyebrow">Your Kobo account</p>
      <Card className="w-bank">
        {account ? (
          <>
            <p className="w-bank-name">{account.bankName}</p>
            <div className="w-bank-number">
              <span className="w-mono">{account.accountNumber}</span>
              <button
                type="button"
                className="ui-btn ui-btn--secondary ui-btn--small"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(account.accountNumber)
                    .then(() => setCopied(true));
                }}
              >
                <span key={String(copied)} className="w-swap">
                  {copied ? "Copied" : "Copy"}
                </span>
              </button>
            </div>
            <p className="w-bank-holder">{account.accountName}</p>
          </>
        ) : (
          <>
            <Skeleton height={18} width="50%" />
            <Skeleton height={32} width="80%" />
            <Skeleton height={18} width="60%" />
          </>
        )}
      </Card>
      <p className="w-line">
        Send any amount from your bank app. It shows up here in a few seconds.
      </p>

      <Card>
        <p className="w-card-title">No data?</p>
        <p className="w-card-text">
          Dial your bank&apos;s USSD code and transfer to this account number.
        </p>
      </Card>
    </main>
  );
}
