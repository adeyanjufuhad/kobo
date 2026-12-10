import { formatKobo } from "@kobo/shared/money";

/** Every amount on screen (MONEY-1, UI-10): integer kobo in, `₦1,250` out, never wraps. */
export function MoneyText({
  kobo,
  size = "inline",
  className,
}: {
  kobo: number;
  size?: "inline" | "big" | "huge";
  className?: string;
}) {
  return (
    <span
      className={`ui-money ui-money--${size} ${className ?? ""}`}
      style={{ whiteSpace: "nowrap" }}
    >
      {formatKobo(kobo)}
    </span>
  );
}
