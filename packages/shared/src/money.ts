// MONEY-1: money is an integer number of kobo. ₦1 = 100 kobo.

/** Naira to kobo. `naira(12.5) === 1250`. */
export const naira = (n: number): number => Math.round(n * 100);

/** Kobo to display text (TEXT-4): "₦1,250", or "₦1,293.50" when there are kobo. */
export function formatKobo(kobo: number): string {
  if (!Number.isSafeInteger(kobo)) {
    throw new RangeError(`formatKobo expects an integer number of kobo, got ${kobo}`);
  }
  const sign = kobo < 0 ? "-" : "";
  const abs = Math.abs(kobo);
  const whole = Math.floor(abs / 100);
  const rest = abs % 100;
  const nairaText = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const koboText = rest === 0 ? "" : `.${rest.toString().padStart(2, "0")}`;
  return `${sign}₦${nairaText}${koboText}`;
}

/** PAYMENTS.md §8: Kobo's fee on each settled payment, 0.5% (basis points). */
export const VENDOR_FEE_BPS = 50;

/** The vendor's fee on a payment of `amountKobo`, rounded down per payment. Students pay nothing. */
export const vendorFeeKobo = (amountKobo: number): number =>
  Math.floor((amountKobo * VENDOR_FEE_BPS) / 10_000);
