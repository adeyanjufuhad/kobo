"use client";
import { useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { TopBar } from "../../../components/wallet/TopBar";
import { useWallet } from "../../../components/wallet/WalletProvider";
import { api, ApiError, type LinkCode } from "../../../lib/api";

/** S17 */
export default function Telegram() {
  const w = useWallet();
  const [code, setCode] = useState<LinkCode>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="w-page">
      <TopBar title="Telegram" />
      {error && <Banner tone="danger">{error}</Banner>}
      {w.user.telegramLinked ? (
        <Card>
          <p className="w-card-title">Connected to Telegram</p>
          <Button
            variant="secondary"
            needsData
            busy={busy}
            onClick={() =>
              void run(async () => {
                await api.unlinkTelegram();
                await w.refresh();
              })
            }
          >
            Disconnect
          </Button>
        </Card>
      ) : (
        <>
          <p className="w-line">Ask about your money and cash out from Telegram.</p>
          {code ? (
            <Card className="w-linkcode">
              <p className="w-mono w-code-big" aria-label={`Code ${code.code.split("").join(" ")}`}>
                {code.code}
              </p>
              <p className="w-sub">This code works for 10 minutes.</p>
              <a
                className="ui-btn ui-btn--primary"
                href={code.botUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open Telegram
              </a>
            </Card>
          ) : (
            <Button
              needsData
              busy={busy}
              onClick={() => void run(async () => setCode(await api.linkCode()))}
            >
              Get my code
            </Button>
          )}
        </>
      )}
    </main>
  );
}
