type ShortsIconProps = {
  className?: string;
};

// A pair of denim shorts. Decorative.
export function ShortsIcon({ className }: ShortsIconProps) {
  return (
    <svg
      viewBox="0 0 100 80"
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="var(--color-ink)"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 10 H88 L96 72 H58 L50 34 L42 72 H4 Z" fill="var(--color-denim)" />
      {/* waistband + drawstring */}
      <path d="M11 21 H89" />
      <path d="M47 21 q-4 7 -1 12" />
      <path d="M53 21 q4 7 1 12" />
      {/* pocket stitching */}
      <path d="M20 21 q2 10 12 12" strokeWidth={2} strokeDasharray="3 4" />
      <path d="M80 21 q-2 10 -12 12" strokeWidth={2} strokeDasharray="3 4" />
      {/* hems */}
      <path d="M6 63 H43" strokeWidth={2} />
      <path d="M57 63 H94" strokeWidth={2} />
    </svg>
  );
}
