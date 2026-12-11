// PAYMENTS.md §8: 0.5%, rounded down per payment. David's TASK-04 adds `vendorFeeKobo` and
// `VENDOR_FEE_BPS` to @kobo/shared/money; switch to those and delete this file when it lands.
export const VENDOR_FEE_BPS = 50;
export const vendorFeeKobo = (amountKobo: number): number =>
  Math.floor((amountKobo * VENDOR_FEE_BPS) / 10_000);
