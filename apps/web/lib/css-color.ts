/**
 * Canvas and WebGL can't read CSS variables, so components that paint pixels read their
 * colours from app/tokens.css at runtime with these (UI-6).
 */

/** A token's value, e.g. readToken("--green-600") → "#0b6e4f". Empty before the CSS loads. */
export function readToken(name: string): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** "var(--green-600)" → "#0b6e4f". Any other colour string comes back as it is. */
export function resolveColor(value: string): string {
  const match = /^var\((--[\w-]+)\)$/.exec(value.trim());
  if (!match) return value;
  return readToken(match[1]!) || value;
}

/** A hex token as 0–255 channels, for writing straight into ImageData. */
export function tokenRgb(name: string): [number, number, number] {
  const hex = readToken(name).replace("#", "");
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex.slice(0, 6);
  const channel = (i: number) => parseInt(full.slice(i, i + 2), 16) || 0;
  return [channel(0), channel(2), channel(4)];
}
