"use client";
import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useOnline } from "../../lib/online";

type Variant = "primary" | "secondary" | "quiet";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** Needs the network: when offline it shows `Needs data` and is disabled (SCREENS.md). */
  needsData?: boolean;
  busy?: boolean;
  size?: "normal" | "small";
  children: ReactNode;
}

export function Button({
  variant = "primary",
  needsData = false,
  busy = false,
  size = "normal",
  disabled,
  children,
  className,
  type = "button",
  ...rest
}: Props) {
  const online = useOnline();
  const blocked = needsData && !online;
  return (
    <button
      type={type}
      className={`ui-btn ui-btn--${variant} ${size === "small" ? "ui-btn--small" : ""} ${className ?? ""}`}
      disabled={disabled || blocked || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {blocked ? "Needs data" : children}
    </button>
  );
}

/** A link that looks like a button. Needs-data links become disabled buttons when offline. */
export function ButtonLink({
  href,
  variant = "primary",
  needsData = false,
  disabled = false,
  size = "normal",
  children,
}: {
  href: string;
  variant?: Variant;
  needsData?: boolean;
  disabled?: boolean;
  size?: "normal" | "small";
  children: ReactNode;
}) {
  const online = useOnline();
  const cls = `ui-btn ui-btn--${variant} ${size === "small" ? "ui-btn--small" : ""}`;
  if (disabled || (needsData && !online)) {
    return (
      <button type="button" className={cls} disabled>
        {needsData && !online && !disabled ? "Needs data" : children}
      </button>
    );
  }
  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}
