import type { ReactNode } from "react";

export type PillTone = "green" | "gold" | "red" | "mute";

export function StatusPill({ tone = "green", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={`ui-pill ui-pill--${tone}`}>{children}</span>;
}
