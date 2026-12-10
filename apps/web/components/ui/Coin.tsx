/* eslint-disable @next/next/no-img-element */
import type { CSSProperties } from "react";

/**
 * A gold Kobo coin. Uses the Flow renders in /images/coins when they exist
 * (coin-1..coin-4, transparent PNG); falls back to a flat SVG coin.
 */
export const COIN_IMAGES_READY = true;

export function Coin({
  variant = 1,
  className,
  style,
}: {
  variant?: 1 | 2 | 3 | 4;
  className?: string;
  style?: CSSProperties;
}) {
  if (COIN_IMAGES_READY) {
    return (
      <img
        src={`/images/coins/coin-${variant}.png`}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={`ui-coin ${className ?? ""}`}
        style={style}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 100 100"
      className={`ui-coin ${className ?? ""}`}
      style={style}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="kc-face" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#ffe9a6" />
          <stop offset=".55" stopColor="#f2b632" />
          <stop offset="1" stopColor="#c98a12" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="52" r="44" fill="#b87b0d" />
      <circle cx="50" cy="48" r="44" fill="url(#kc-face)" />
      <circle
        cx="50"
        cy="48"
        r="34"
        fill="none"
        stroke="#c98a12"
        strokeOpacity=".55"
        strokeWidth="2"
      />
      <path d="M40 30h8v15l12-15h10l-13 15 14 19H60l-9-13-3 4v9h-8z" fill="#a8700a" />
    </svg>
  );
}
