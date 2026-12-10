import type { ReactNode } from "react";

/** Full-width message. `danger` for API errors (with Try again), `success`, `warn`. */
export function Banner({
  tone,
  children,
  onRetry,
}: {
  tone: "danger" | "success" | "warn";
  children: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div className={`ui-banner ui-banner--${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <span>{children}</span>
      {onRetry && (
        <button type="button" className="ui-banner-retry" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
