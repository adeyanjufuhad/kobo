"use client";
import { createRequest, MAX_PAYMENT_KOBO, MIN_PAYMENT_KOBO } from "@kobo/engine";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { Button, ButtonLink } from "../../../../components/ui/Button";
import { QrShow } from "../../../../components/wallet/QrShow";
import { TopBar } from "../../../../components/wallet/TopBar";
import { useWallet } from "../../../../components/wallet/WalletProvider";
import { nowSeconds, randomBytes } from "../../../../lib/device";
import * as store from "../../../../lib/store";

/** One request per customer: reuse the open one for this vendor and amount, else make a new one. */
function openRequest(vendorId: string, vendorName: string, amountKobo: number): string {
  const open = store.getPendingRequest();
  if (open && open.amountKobo === amountKobo && (!open.vendorId || open.vendorId === vendorId)) {
    return open.text;
  }
  const text = createRequest({
    vendorId,
    vendorName,
    amountKobo,
    requestId: randomBytes(8),
    now: nowSeconds(),
  });
  store.setPendingRequest({ text, amountKobo, vendorId });
  return text;
}

function RequestCode() {
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useWallet();
  const paramAmount = params.get("a");
  const amount =
    paramAmount !== null ? Number(paramAmount) : (store.getPendingRequest()?.amountKobo ?? 0);
  const valid =
    Number.isInteger(amount) && amount >= MIN_PAYMENT_KOBO && amount <= MAX_PAYMENT_KOBO;
  const name = (user.businessName ?? user.name).slice(0, 40);

  const text = useMemo(
    () => (valid ? openRequest(user.id, name, amount) : ""),
    [valid, amount, user.id, name],
  );

  if (!valid) {
    return (
      <ButtonLink href="/app/receive" variant="secondary">
        Change amount
      </ButtonLink>
    );
  }
  return (
    <>
      <h2 className="w-title">Ask them to scan this</h2>
      <QrShow text={text} amountKobo={amount} name={name} label={`Payment request for ${name}`} />
      <div className="w-actions w-actions--bottom">
        <Button onClick={() => router.push("/app/receive/scan")}>Scan their code</Button>
        <Button
          variant="quiet"
          onClick={() => {
            store.setPendingRequest(undefined);
            router.replace("/app/receive");
          }}
        >
          Change amount
        </Button>
      </div>
    </>
  );
}

/** S13 */
export default function ReceiveRequest() {
  return (
    <main className="w-page">
      <TopBar title="Receive" back="/app/receive" />
      <Suspense>
        <RequestCode />
      </Suspense>
    </main>
  );
}
