import { QR_SVG } from "./qr-svg";

/** Static demo QR (text KOBO1.demo). Decorative on the landing page. */
export function Qr({ className }: { className?: string }) {
  return (
    <span
      className={`ui-qr ${className ?? ""}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: QR_SVG }}
    />
  );
}
