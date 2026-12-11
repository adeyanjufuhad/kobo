// Screen words that more than one screen needs (SCREENS.md, OFFLINE_PROTOCOL.md §7).
import type { PayError, VerifyError } from "@kobo/engine";
import { formatKobo } from "@kobo/shared/money";

/** S8: why the phone couldn't pay. */
export function payErrorMessage(error: PayError, leftKobo: number, maxPaymentKobo: number): string {
  switch (error) {
    case "not_enough_offline_money":
      return `You only have ${formatKobo(leftKobo)} offline. Load more when you have data.`;
    case "over_payment_limit":
      return `Offline payments are up to ${formatKobo(maxPaymentKobo)}.`;
    case "already_paid_this_request":
      return "You already paid this. Ask the vendor for a new code.";
    case "allowance_expired":
      return "Your offline money has expired. Renew it when you have data.";
    case "allowance_closed":
      return "This offline money was returned to your wallet. Load more when you have data.";
    case "under_payment_minimum":
      return "Offline payments start at ₦50.";
    case "bad_request":
      return "That isn't a Kobo code. Ask the vendor to show it again.";
  }
}

/** S15: why the vendor's phone refused a payment. */
export const VERIFY_MESSAGES: Record<VerifyError, string> = {
  malformed: "That isn't a Kobo payment code. Ask them to show it again.",
  bad_allowance_signature: "This code isn't genuine. Don't accept it.",
  bad_token_signature: "This code isn't genuine. Don't accept it.",
  allowance_expired: "Their offline money has expired. They need to go online to renew it.",
  wrong_vendor: "This payment is for a different vendor.",
  wrong_request: "This code is for a different payment. Ask them to scan your new code.",
  wrong_amount: "The amount doesn't match. Ask them to scan your code again.",
  over_payment_limit: "This payment is over their offline limit.",
  over_allowance: "This payment is over their offline limit.",
  already_used: "This code was already used here.",
};

/** "Fri 6pm" in Lagos time. */
export function shortWhen(unixSeconds: number): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Lagos",
  }).formatToParts(new Date(unixSeconds * 1000));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const minute = get("minute");
  const period = get("dayPeriod").toLowerCase().replace(/\./g, "").replace(/\s/g, "");
  return `${get("weekday")} ${get("hour")}${minute === "00" ? "" : `:${minute}`}${period}`;
}

/** "Today", "Yesterday" or "Mon 14 Dec", for grouping lists by day. */
export function dayLabel(ms: number, nowMs = Date.now()): string {
  const fmt = (t: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date(t));
  if (fmt(ms) === fmt(nowMs)) return "Today";
  if (fmt(ms) === fmt(nowMs - 86_400_000)) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(ms));
}

export function timeOfDay(ms: number): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Lagos",
  })
    .format(new Date(ms))
    .replace(/\s/g, "")
    .toLowerCase();
}

/** Today's date in Lagos as YYYY-MM-DD, for /vendor/summary. */
export function lagosToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
}
