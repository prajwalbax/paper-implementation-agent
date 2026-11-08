type LogoProps = {
  size?: number;
  className?: string;
};

// The Shortsman: a short man in very long shorts. Decorative; pair it with the text wordmark.
export function LogoMark({ size = 40, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="var(--color-ink)"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* hair tuft */}
      <path d="M29.5 6 q2.5 -3.5 5 0" />
      {/* head */}
      <circle cx="32" cy="14" r="8.5" fill="var(--color-paper)" />
      <circle cx="29" cy="13" r="1.1" fill="var(--color-ink)" stroke="none" />
      <circle cx="35" cy="13" r="1.1" fill="var(--color-ink)" stroke="none" />
      <path d="M29 17 q3 2.5 6 0" />
      {/* arms */}
      <path d="M25 27 l-5 6" />
      <path d="M39 27 l5 6" />
      {/* t-shirt */}
      <path d="M24.5 25.5 q7.5 -4 15 0 l0.5 8 h-16 z" fill="var(--color-sunny)" />
      {/* the very long shorts */}
      <path
        d="M23.5 33 h17 l2.5 21 h-9.5 l-1.5 -13 l-1.5 13 h-9.5 z"
        fill="var(--color-denim)"
      />
      <path d="M23.5 36.5 h17" />
      {/* tiny legs + feet */}
      <path d="M27 54 v3.5" />
      <path d="M37 54 v3.5" />
      <path d="M24 59 h5" strokeWidth={3} />
      <path d="M35 59 h5" strokeWidth={3} />
    </svg>
  );
}
