// Every error code and its default message, from docs/API.md §2 (ERR-1, ERR-2).
// The web app and the bot show these when the API sends a code without a message.
export const ERROR_CODES = {
  invalid_input: "Check {field}: {reason}.",
  allowance_too_large: "Offline money is up to ₦5,000.",
  payout_too_small: "The smallest cash-out is ₦500.",
  payout_too_large: "That's more than you can cash out at once.",
  unauthenticated: "Please log in again.",
  wrong_pin: "That PIN isn't right. {n} tries left.",
  forbidden: "You can't do that.",
  account_frozen: "Your account is paused while we check a payment.",
  not_found: "We couldn't find that.",
  phone_taken: "That number already has an account. Log in instead.",
  insufficient_funds: "You don't have enough in your wallet for that.",
  allowance_open: "This phone already has offline money. Renew it instead.",
  bank_not_set: "Add your bank first.",
  pin_locked: "Too many tries. Try again in 15 minutes.",
  rate_limited: "Slow down a little and try again.",
  novac_unavailable: "Our payment partner isn't answering. Try again in a minute.",
  unavailable: "Kobo isn't available right now. Try again in a moment.",
  // Not in API.md §2 yet: the 500 for errors nobody expected (TASK-01 §4.3).
  internal: "Something went wrong on our side. Try again in a moment.",
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}
