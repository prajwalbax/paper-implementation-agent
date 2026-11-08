// The Shortsman mascot, larger and posable. Same character as the logo:
// a short man in very long denim shorts. Decorative (aria-hidden).

export type MascotPose = "idle" | "working" | "oops" | "wave";

type MascotProps = {
  pose?: MascotPose;
  className?: string;
};

export function Mascot({ pose = "idle", className = "" }: MascotProps) {
  return (
    <svg
      viewBox="0 0 128 128"
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="var(--color-ink)"
      strokeWidth={3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* arms first, so the t-shirt overlaps the shoulders */}
      {pose === "oops" ? (
        <>
          <path d="M50 55 l-11 -13" />
          <path d="M78 55 l11 -13" />
        </>
      ) : (
        <path d="M50 55 l-10 12" />
      )}
      {pose === "idle" && <path d="M78 55 l10 12" />}
      {pose === "working" && <path d="M78 55 l12 -9" />}
      {pose === "wave" && (
        <>
          <path d="M78 55 l9 -15" />
          <path d="M94 34 q4 4 1 9" strokeWidth={2.5} />
          <path d="M99 30 q6 6 2 13" strokeWidth={2.5} />
        </>
      )}

      {/* hair tuft + head */}
      <path d="M58 12 q6 -8 12 0" />
      <circle cx="64" cy="28" r="17" fill="var(--color-paper)" />
      <Face pose={pose} />

      {/* t-shirt */}
      <path d="M49 51 q15 -8 30 0 l1 16 h-32 z" fill="var(--color-sunny)" />

      {/* the very long shorts */}
      <path d="M47 66 h34 l5 42 h-19 l-3 -26 l-3 26 h-19 z" fill="var(--color-denim)" />
      <path d="M47 73 h34" />
      <path d="M64 73 v6" strokeWidth={2.5} />

      {/* tiny legs + feet */}
      <path d="M54 108 v7" />
      <path d="M74 108 v7" />
      <path d="M47 118 h11" strokeWidth={4.5} />
      <path d="M70 118 h11" strokeWidth={4.5} />

      {pose === "working" && <Scissors />}
      {pose === "oops" && (
        <path d="M88 14 q5 7 0 10 q-5 -3 0 -10 z" fill="var(--color-denim)" strokeWidth={2} />
      )}
    </svg>
  );
}

function Face({ pose }: { pose: MascotPose }) {
  if (pose === "working") {
    // Focused: squinty eyes, tongue-out concentration.
    return (
      <>
        <path d="M55 26 h5" />
        <path d="M68 26 h5" />
        <path d="M60 35 h8" />
        <path d="M65 35 q1 4 3 0" strokeWidth={2} fill="var(--color-error)" />
      </>
    );
  }
  if (pose === "oops") {
    return (
      <>
        <path d="M54 20 l5 2" strokeWidth={2.5} />
        <path d="M74 20 l-5 2" strokeWidth={2.5} />
        <circle cx="58" cy="27" r="2.2" fill="var(--color-ink)" stroke="none" />
        <circle cx="70" cy="27" r="2.2" fill="var(--color-ink)" stroke="none" />
        <path d="M58 37 q6 -5 12 0" />
      </>
    );
  }
  return (
    <>
      <circle cx="58" cy="26" r="2.2" fill="var(--color-ink)" stroke="none" />
      <circle cx="70" cy="26" r="2.2" fill="var(--color-ink)" stroke="none" />
      <path d="M58 33 q6 5 12 0" />
    </>
  );
}

function Scissors() {
  // Blades pivot around the screw at (96, 42) and snip while working (motion-safe).
  return (
    <g strokeWidth={2.5}>
      <circle cx="90" cy="49" r="3.5" fill="var(--color-paper)" />
      <circle cx="96" cy="51" r="3.5" fill="var(--color-paper)" />
      <g className="mascot-snip" style={{ transformOrigin: "96px 42px" }}>
        <path d="M92 46 L 96 42 L 110 30" />
      </g>
      <g className="mascot-snip mascot-snip-reverse" style={{ transformOrigin: "96px 42px" }}>
        <path d="M96 48 L 96 42 L 112 36" />
      </g>
      <circle cx="96" cy="42" r="1.2" fill="var(--color-ink)" stroke="none" />
    </g>
  );
}
