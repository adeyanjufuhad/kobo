"use client";
import { MAX_PAYMENT_KOBO, MIN_PAYMENT_KOBO } from "@kobo/engine";
import { formatKobo } from "@kobo/shared/money";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AmountPad } from "../../../components/ui/AmountPad";
import { Button } from "../../../components/ui/Button";
import { TopBar } from "../../../components/wallet/TopBar";
import { vendorFeeKobo } from "../../../lib/fee";

/** S12 */
export default function Receive() {
  const router = useRouter();
  const [amount, setAmount] = useState(0);
  const tooSmall = amount < MIN_PAYMENT_KOBO;
  const tooBig = amount > MAX_PAYMENT_KOBO;

  return (
    <main className="w-page">
      <TopBar title="Receive" />
      <AmountPad valueKobo={amount} onChange={setAmount} maxNaira={99_999} />
      <p className="w-line" aria-live="polite">
        {tooBig
          ? `Offline payments are up to ${formatKobo(MAX_PAYMENT_KOBO)}.`
          : tooSmall
            ? amount === 0
              ? "Type the amount."
              : `Offline payments start at ${formatKobo(MIN_PAYMENT_KOBO)}.`
            : `You'll get ${formatKobo(amount - vendorFeeKobo(amount))} after the 0.5% fee.`}
      </p>
      <div className="w-actions w-actions--bottom">
        <Button
          disabled={tooSmall || tooBig}
          onClick={() => router.push(`/app/receive/request?a=${amount}`)}
        >
          Show code
        </Button>
      </div>
    </main>
  );
}
