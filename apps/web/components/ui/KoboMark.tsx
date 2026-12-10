/** Gold coin with a "k" cut out. */
export function KoboMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill="var(--gold-500)" />
      <circle
        cx="16"
        cy="16"
        r="12.5"
        fill="none"
        stroke="var(--green-900)"
        strokeOpacity=".14"
        strokeWidth="1.2"
      />
      <path
        d="M11.6 8.6h3.2v7.3l5.4-5.6h4l-5.7 5.7 6 7.4h-4l-4.2-5.3-1.5 1.5v3.8h-3.2z"
        fill="var(--green-900)"
      />
    </svg>
  );
}
