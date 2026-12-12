"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "../../../../components/ui/Button";
import { noteInstallMoment } from "../../../../components/wallet/InstallPrompt";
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

  // A payment was made: Kobo has earned the install offer (TASK-05 §4).
  useEffect(() => {
    if (shown) noteInstallMoment();
  }, [shown]);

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
