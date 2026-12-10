import type { ReactNode } from "react";
import { MoneyText } from "../ui/MoneyText";

/** The big number at the top of a home screen. */
export function BalanceCard({
  label,
  kobo,
  children,
}: {
  label: string;
  kobo: number;
  children?: ReactNode;
}) {
  return (
    <section className="w-balance" aria-label={label}>
      <p className="w-eyebrow">{label}</p>
      <MoneyText kobo={kobo} size="huge" />
      {children}
    </section>
  );
}
