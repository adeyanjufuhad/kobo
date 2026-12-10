"use client";
import { createPaymentToken, decodeRequest, type Request } from "@kobo/engine";
import { formatKobo } from "@kobo/shared/money";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Banner } from "../../../../components/ui/Banner";
import { Button } from "../../../../components/ui/Button";
import { PinPad } from "../../../../components/ui/PinPad";
import { payErrorMessage } from "../../../../components/wallet/copy";
import { TopBar } from "../../../../components/wallet/TopBar";
import { leftKobo, useWallet } from "../../../../components/wallet/WalletProvider";
import { nowSeconds } from "../../../../lib/device";
import { checkPin } from "../../../../lib/session";
import * as store from "../../../../lib/store";

function Confirm() {
  const params = useSearchParams();
  const router = useRouter();
  const w = useWallet();
  const text = params.get("r") ?? "";
  const request = useMemo<Request | null>(() => {
    try {
      return decodeRequest(text);
    } catch {
      return null;
    }
  }, [text]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const pay = async (pin: string) => {
    if (!request) return;
    setBusy(true);
    setError("");
    try {
      if (!(await checkPin(pin))) {
        setError("That PIN isn't right.");
        return;
      }
      // Read fresh from disk: the screen's copy could be stale after another payment.
      const state = await store.getOpenAllowance();
      const device = await store.getDevice();
      if (!state || !device) {
        setError("You have no offline money. Load some when you have data.");
        return;
      }
      const result = createPaymentToken(state, text, device.privateKey, nowSeconds());
      if (!result.ok) {
        setError(payErrorMessage(result.error, leftKobo(state), state.maxPaymentKobo));
        return;
      }
      // WEB-5: the new state is on disk before the code can be shown.
      await store.saveAllowance(result.state);
      store.memory.shownToken = {
        token: result.token,
        vendorName: request.vendorName,
        amountKobo: request.amountKobo,
      };
      await store.addSentPayment({
        token: result.token,
        vendorName: request.vendorName,
        amountKobo: request.amountKobo,
        at: nowSeconds(),
      });
      await w.refresh();
      router.replace("/app/pay/show");
    } catch (err) {
      console.error("[pay] couldn't save the payment", err);
      setError("Something went wrong on this phone. Nothing was paid. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!request) {
    return (
      <>
        <Banner tone="danger">That isn&apos;t a Kobo code.</Banner>
        <Button variant="secondary" onClick={() => router.replace("/app/pay/scan")}>
          Scan again
        </Button>
      </>
    );
  }

  return (
    <>
      <section className="w-paying">
        <p className="w-eyebrow">Paying</p>
        <p className="w-paying-name">{request.vendorName}</p>
        <p className="ui-money ui-money--huge">{formatKobo(request.amountKobo)}</p>
        <p className="w-line">From your offline money ({formatKobo(w.readyKobo)} left).</p>
      </section>
      {error && <Banner tone="danger">{error}</Banner>}
      <PinPad label="Your PIN" disabled={busy || w.user.frozen} onComplete={(p) => void pay(p)} />
      <Button busy={busy} disabled>
        Pay {formatKobo(request.amountKobo)}
      </Button>
    </>
  );
}

/** S8 */
export default function PayConfirm() {
  return (
    <main className="w-page">
      <TopBar title="Pay" back="/app/pay/scan" />
      <Suspense>
        <Confirm />
      </Suspense>
    </main>
  );
}
