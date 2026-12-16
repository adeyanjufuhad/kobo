"use client";
import { verifyPaymentToken } from "@kobo/engine";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { VERIFY_MESSAGES } from "../../../../components/wallet/copy";
import { QrScan } from "../../../../components/wallet/QrScan";
import { TopBar } from "../../../../components/wallet/TopBar";
import { useWallet } from "../../../../components/wallet/WalletProvider";
import { issuerPublicKey, nowSeconds } from "../../../../lib/device";
import * as store from "../../../../lib/store";

/** S14 */
export default function ReceiveScan() {
  const router = useRouter();
  const w = useWallet();
  const working = useRef(false);
  const pending = store.getPendingRequest();

  useEffect(() => {
    if (!pending) router.replace("/app/receive");
  }, [pending, router]);

  const onScan = async (text: string) => {
    const active = store.getPendingRequest();
    if (!active || working.current) return;
    working.current = true;
    try {
      const seen = await store.getReceivedKeys();
      const result = verifyPaymentToken(text, {
        mode: "vendor",
        issuerPublicKey: await issuerPublicKey(),
        now: nowSeconds(),
        vendorId: w.user.id,
        pendingRequest: active.text,
        hasSeen: (allowanceId, seq) => seen.has(store.receivedKey(allowanceId, seq)),
      });
      if (!result.ok) {
        store.setReceiveResult({ ok: false, message: VERIFY_MESSAGES[result.code] });
      } else {
        const p = result.payment;
        await store.receivePayment(
          { token: p.token, receivedAt: nowSeconds(), amountKobo: p.amountKobo, status: "waiting" },
          p.allowanceId,
          p.seq,
        );
        store.setPendingRequest(undefined);
        store.setReceiveResult({ ok: true, token: p.token, amountKobo: p.amountKobo });
      }
      router.replace("/app/receive/result");
    } catch (err) {
      console.error("[receive] couldn't save the payment", err);
      store.setReceiveResult({
        ok: false,
        message: "This phone couldn't save the payment. Scan their code again.",
      });
      router.replace("/app/receive/result");
    } finally {
      working.current = false;
    }
  };

  if (!pending) return null;

  return (
    <main className="w-page">
      <TopBar title="Receive" back={`/app/receive/request?a=${pending.amountKobo}`} />
      <QrScan onScan={(t) => void onScan(t)} hint="Scan the code on their phone." />
    </main>
  );
}
