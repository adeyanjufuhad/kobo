"use client";
import { MAX_ALLOWANCE_KOBO, newPayerState } from "@kobo/engine";
import { formatKobo } from "@kobo/shared/money";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { MoneyText } from "../../../components/ui/MoneyText";
import { TopBar } from "../../../components/wallet/TopBar";
import { useWallet } from "../../../components/wallet/WalletProvider";
import { api, ApiError } from "../../../lib/api";
import * as store from "../../../lib/store";
import { noteInstallMoment } from "../../../components/wallet/InstallPrompt";

const CHIPS = [50_000, 100_000, 200_000, 500_000];

/** Close an allowance, sending every token it made, and mark it closed here. */
async function closeOld(allowanceId: string): Promise<void> {
  const local = (await store.getAllowances()).find((a) => a.allowanceId === allowanceId);
  const res = await api.closeAllowance(allowanceId, local?.spentLog ?? []);
  if (!local) return;
  const synced = new Set(local.syncedSeqs);
  for (const r of res.results) if (r.status !== "invalid") synced.add(r.seq);
  await store.saveAllowance({
    ...local,
    closed: true,
    syncedSeqs: [...synced].sort((a, b) => a - b),
  });
}

/** S6 */
export default function Load() {
  const w = useWallet();
  const router = useRouter();
  const wallet = w.me?.balances.walletKobo ?? 0;
  const old = w.payer;
  // Renewing returns what's left of the old offline money to the wallet first.
  const available = wallet + (old ? old.amountKobo - old.cumulativeKobo : 0);
  const max = Math.min(MAX_ALLOWANCE_KOBO, available);
  // Until the person picks, offer ₦2,000 or as much as they can.
  const [chosen, setAmount] = useState<number | null>(null);
  const amount = chosen ?? Math.min(200_000, Math.floor(max / 100) * 100);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const valid = amount >= 5_000 && amount <= max && amount % 100 === 0;

  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const device = await store.getDevice();
      if (!device) throw new Error("no device");
      if (old) await closeOld(old.allowanceId);
      let res;
      try {
        res = await api.createAllowance({ deviceId: device.deviceId, amountKobo: amount });
      } catch (err) {
        // Open on the server but not on this phone (cleared storage): close it, then retry once.
        const openId =
          err instanceof ApiError && err.code === "allowance_open"
            ? (err.body as { allowanceId?: string } | undefined)?.allowanceId
            : undefined;
        if (!openId) throw err;
        await closeOld(openId);
        res = await api.createAllowance({ deviceId: device.deviceId, amountKobo: amount });
      }
      await store.saveAllowance(newPayerState(res.allowance));
      await w.refresh();
      noteInstallMoment();
      router.replace("/app");
    } catch (err) {
      setBusy(false);
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    }
  };

  return (
    <main className="w-page">
      <TopBar title="Load offline money" />
      {error && <Banner tone="danger">{error}</Banner>}
      <Card className="w-split">
        <span>
          <span className="w-eyebrow">Wallet</span>
          <MoneyText kobo={wallet} />
        </span>
        <span>
          <span className="w-eyebrow">Offline money</span>
          <MoneyText kobo={w.readyKobo} />
        </span>
      </Card>

      <fieldset className="w-chips">
        <legend className="w-field-label">How much?</legend>
        {CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            className={`w-chip ${amount === c && !custom ? "is-on" : ""}`}
            aria-pressed={amount === c && !custom}
            disabled={c > max}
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
            placeholder={String(Math.floor(max / 100))}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 5);
              setCustom(digits);
              setAmount(Number(digits || "0") * 100);
            }}
          />
        </span>
      </label>
      {amount > max && (
        <p className="w-line w-line--warn">The most you can load now is {formatKobo(max)}.</p>
      )}
      <p className="w-line">
        Offline money works with no data for 3 days. What&apos;s left goes back to your wallet.
      </p>

      <div className="w-actions w-actions--bottom">
        <Button
          needsData
          busy={busy}
          disabled={!valid || w.user.frozen}
          onClick={() => void load()}
        >
          {old ? "Renew offline money" : `Load ${formatKobo(valid ? amount : 0)}`}
        </Button>
      </div>
    </main>
  );
}
