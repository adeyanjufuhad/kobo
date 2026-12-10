"use client";
import { decodeRequest } from "@kobo/engine";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner } from "../../../../components/ui/Banner";
import { QrScan } from "../../../../components/wallet/QrScan";
import { TopBar } from "../../../../components/wallet/TopBar";

/** S7 */
export default function PayScan() {
  const router = useRouter();
  const [error, setError] = useState("");

  const onScan = (text: string) => {
    try {
      decodeRequest(text);
    } catch {
      setError("That isn't a Kobo code.");
      return;
    }
    // Requests are short-lived and not secret, so the URL is fine for them (TASK-03 Don't).
    router.push(`/app/pay/confirm?r=${encodeURIComponent(text)}`);
  };

  return (
    <main className="w-page">
      <TopBar title="Pay" />
      {error && <Banner tone="danger">{error}</Banner>}
      <QrScan onScan={onScan} hint="Scan the code on the vendor's phone." />
    </main>
  );
}
