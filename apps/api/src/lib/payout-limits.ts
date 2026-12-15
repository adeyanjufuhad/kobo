// How big one cash-out can be (PAYMENTS.md §6). Shared by payouts, the bot and the assistant, so
// they all refuse the same amounts.
import { formatKobo } from "@kobo/shared/money";
import { env } from "./env";
import { ApiError } from "./errors";

export interface PayoutLimits {
  minKobo: number;
  /** null: no limit except the wallet. */
  maxKobo: number | null;
}

const NORMAL: PayoutLimits = { minKobo: 50_000, maxKobo: null };
/** Novac refuses bigger test transfers: "Test amount must not be greater than NGN 200." */
const TEST_MODE: PayoutLimits = { minKobo: 10_000, maxKobo: 20_000 };

/** Novac's key decides the mode: its test keys look like `nc_testsk_…`. */
export function payoutLimits(): PayoutLimits {
  const key = process.env.NOVAC_SECRET_KEY || env.NOVAC_SECRET_KEY || "";
  return /^([a-z]+_)?test/i.test(key) ? TEST_MODE : NORMAL;
}

/** Throws 400 payout_too_small or payout_too_large, worded for the person. */
export function checkPayoutAmount(amountKobo: number): void {
  const { minKobo, maxKobo } = payoutLimits();
  if (!Number.isSafeInteger(amountKobo) || amountKobo < minKobo) {
    throw new ApiError("payout_too_small", 400, `The smallest cash-out is ${formatKobo(minKobo)}.`);
  }
  if (maxKobo !== null && amountKobo > maxKobo) {
    throw new ApiError("payout_too_large", 400, testModeNote(maxKobo));
  }
}

export const testModeNote = (maxKobo: number) =>
  `Kobo is in test mode, so each cash-out can be up to ${formatKobo(maxKobo)}.`;
