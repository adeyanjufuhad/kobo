// Plain words for the admin pages (TEXT rules): enum values never reach the screen.
import type { Confidence, FraudKind, SuggestedAction } from "@kobo/shared/api";
import type { PillTone } from "../../components/ui/StatusPill";

export const KIND: Record<FraudKind, string> = {
  double_spend: "Same money twice",
  overspend: "Over the offline amount",
  after_close: "After it was closed",
};

export const ACTION: Record<SuggestedAction, string> = {
  keep_frozen: "Keep frozen",
  unfreeze_with_warning: "Unfreeze with a warning",
  needs_human: "Needs a person to look",
};

export const ACTION_TONE: Record<SuggestedAction, PillTone> = {
  keep_frozen: "red",
  unfreeze_with_warning: "green",
  needs_human: "gold",
};

export const CONFIDENCE: Record<Confidence, string> = {
  low: "Low confidence",
  medium: "Medium confidence",
  high: "High confidence",
};

export const TX_KIND: Record<string, string> = {
  topup: "Top-up",
  allowance_issue: "Loaded offline money",
  allowance_release: "Offline money returned",
  settlement: "Offline payment",
  settlement_conflict: "Payment used twice",
  fraud_cover: "Covered by Kobo",
  payout: "Cash-out",
  payout_failed: "Cash-out failed",
};

const LAGOS: Intl.DateTimeFormatOptions = {
  timeZone: "Africa/Lagos",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
};

/** "13 Dec, 14:05:09" in Lagos time. */
export const when = (iso: string): string => new Date(iso).toLocaleString("en-GB", LAGOS);
