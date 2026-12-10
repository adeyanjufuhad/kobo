"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "../../../../components/ui/Button";
import { QrShow } from "../../../../components/wallet/QrShow";
import { TopBar } from "../../../../components/wallet/TopBar";
import * as store from "../../../../lib/store";
import { isSynced } from "../../rows";

type Shown = NonNullable<typeof store.memory.shownToken>;

/** S9: the token comes from memory, never the URL. After a reload, the last unsynced payment. */
export default function PayShow() {
  const router = useRouter();
  const [shown, setShown] = useState<Shown | null | undefined>(store.memory.shownToken);

  useEffect(() => {
    if (shown) return;
    void (async () => {
      const [sent, allowances] = await Promise.all([
        store.getSentPayments(),
        store.getAllowances(),
      ]);
      const last = sent.find((p) => !isSynced(p.token, allowances));
      setShown(
        last
          ? { token: last.token, vendorName: last.vendorName, amountKobo: last.amountKobo }
          : null,
      );
    })();
  }, [shown]);

  useEffect(() => {
    if (shown === null) router.replace("/app");
  }, [shown, router]);

  // Keep the screen on while the vendor scans (the closest thing browsers allow to brightness).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | undefined;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request("screen")
      .then((l) => (lock = l))
      .catch(() => undefined);
    return () => void lock?.release().catch(() => undefined);
  }, []);

  if (!shown) return <main className="w-page" aria-busy="true" />;

  return (
    <main className="w-page">
      <TopBar title="Pay" back={null} />
      <h2 className="w-title">Show this to {shown.vendorName}</h2>
      <QrShow
        text={shown.token}
        amountKobo={shown.amountKobo}
        label={`Payment code for ${shown.vendorName}`}
      />
      <p className="w-line">Hold your screen steady until they see Paid.</p>
      <div className="w-actions w-actions--bottom">
        <Button
          onClick={() => {
            store.memory.shownToken = undefined;
            router.replace("/app");
          }}
        >
          Done
        </Button>
      </div>
    </main>
  );
}
