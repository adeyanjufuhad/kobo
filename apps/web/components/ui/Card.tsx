import type { HTMLAttributes, ReactNode } from "react";

/** Information, not tappable: white, flat, soft shadow (DESIGN.md §4). */
export function Card({
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div className={`ui-card ${className ?? ""}`} {...rest}>
      {children}
    </div>
  );
}
