"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorScreen } from "../../../../components/wallet/ErrorScreen";
import { PaidScreen } from "../../../../components/wallet/PaidScreen";
import { useWallet } from "../../../../components/wallet/WalletProvider";
import { isOnline } from "../../../../lib/online";
import * as store from "../../../../lib/store";
import { syncNow } from "../../../../lib/sync";

/** S15 */
export default function ReceiveResult() {
  const router = useRouter();
  const w = useWallet();
  const [result] = useState(() => store.getReceiveResult());
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (!result) {
      router.replace("/app");
      return;
    }
    if (!result.ok) return;
    void w.refresh();
    if (!isOnline()) return;
    // Online: try to settle at once so the vendor sees it confirmed.
    let cancelled = false;
    void syncNow().then(async () => {
      const item = (await store.getOutbox()).find((o) => o.token === result.token);
      if (!cancelled && item?.status === "settled") setSettled(true);
      await w.refresh();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  if (!result) return null;
  if (!result.ok) {
    return (
      <ErrorScreen
        message={result.message}
        actionLabel="Scan again"
        onAction={() => {
          store.setReceiveResult(undefined);
          router.replace(store.getPendingRequest() ? "/app/receive/scan" : "/app/receive");
        }}
      />
    );
  }
  return (
    <PaidScreen
      amountKobo={result.amountKobo}
      line={settled ? "Settled" : "Saved. It will sync when you're online."}
      onNext={() => {
        store.setReceiveResult(undefined);
        router.replace("/app/receive");
      }}
    />
  );
}
