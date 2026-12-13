// AI_LAYER.md §2 and §4.3: tool results go to the model trimmed, and every `…Kobo` amount
// also comes as the formatted string it must show ("₦12,500"), so it never converts.
import { formatKobo } from "@kobo/shared/money";

const MAX_ITEMS = 10;
const MAX_TEXT = 200;

/**
 * Copies `value`, adding `wallet: "₦12,500"` next to every integer `walletKobo`, cutting arrays
 * to 10 items and strings to 200 characters. Nothing else is added or kept beyond what's given.
 */
export function trim(value: unknown): unknown {
  if (typeof value === "string") {
    return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT - 1)}…` : value;
  }
  if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map(trim);
  if (value instanceof Date) return value.toISOString();
  if (value === null || typeof value !== "object") return value;

  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (v === undefined) continue;
    out[key] = trim(v);
    if (key.endsWith("Kobo") && key.length > 4 && Number.isSafeInteger(v)) {
      out[key.slice(0, -4)] = formatKobo(v as number);
    }
  }
  return out;
}
