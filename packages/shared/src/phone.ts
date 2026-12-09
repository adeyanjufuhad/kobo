// Nigerian mobile numbers: 070, 080, 081, 090, 091 then 8 digits.
const NATIONAL = /^[789][01]\d{8}$/;

/**
 * Normalise a Nigerian mobile number to E.164.
 * Accepts "08031234567", "8031234567", "+2348031234567" (and "2348031234567"),
 * with spaces or dashes. Returns null for anything else.
 */
export function normalisePhone(input: string): string | null {
  const compact = input.replace(/[\s-]/g, "");
  let national: string;
  if (compact.startsWith("+234")) national = compact.slice(4);
  else if (compact.startsWith("234") && compact.length === 13) national = compact.slice(3);
  else if (compact.startsWith("0")) national = compact.slice(1);
  else national = compact;
  return NATIONAL.test(national) ? `+234${national}` : null;
}
