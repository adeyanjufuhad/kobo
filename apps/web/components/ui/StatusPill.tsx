import type { ReactNode } from "react";

export type PillTone = "green" | "gold" | "red" | "mute" | "white";

export function StatusPill({
  tone = "green",
  children,
  className,
}: {
  tone?: PillTone;
  children: ReactNode;
  className?: string;
}) {
  return <span className={`ui-pill ui-pill--${tone} ${className ?? ""}`}>{children}</span>;
}

/**
 * A static offline pill for pictures of the app (the landing's phone screens). The live one,
 * which follows the network, is `OfflinePill` in `OfflinePill.tsx`.
 */
export function OfflineBadge({
  children,
  onDark = false,
}: {
  children: ReactNode;
  onDark?: boolean;
}) {
  return (
    <span className={`ui-offline ${onDark ? "ui-offline--dark" : ""}`}>
      <span className="ui-offline-dot" />
      {children}
    </span>
  );
}
