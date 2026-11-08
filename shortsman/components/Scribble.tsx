// Hand-drawn accents. Decorative only (aria-hidden); they draw themselves in unless the
// visitor prefers reduced motion (see .scribble in globals.css). Use one or two per section.

type Kind = "underline" | "circle" | "arrow" | "arrow-down" | "star" | "strike" | "squiggle";

type ScribbleProps = {
  kind: Kind;
  className?: string;
  color?: string;
  strokeWidth?: number;
};

const SHAPES: Record<Kind, { viewBox: string; paths: string[]; stretch?: boolean }> = {
  underline: { viewBox: "0 0 200 12", paths: ["M2 8 C 40 2, 80 11, 120 5 S 180 4, 198 7"], stretch: true },
  circle: {
    viewBox: "0 0 200 80",
    paths: ["M108 6 C 52 2, 6 18, 8 42 C 10 68, 70 78, 128 72 C 182 66, 198 44, 190 26 C 180 8, 120 2, 70 10"],
    stretch: true,
  },
  arrow: { viewBox: "0 0 120 60", paths: ["M6 48 C 30 10, 70 6, 108 22", "M92 10 L 110 23 L 92 34"] },
  "arrow-down": { viewBox: "0 0 60 120", paths: ["M30 6 C 14 40, 46 70, 30 108", "M16 92 L 30 110 L 44 92"] },
  star: { viewBox: "0 0 40 40", paths: ["M20 3 L24 15 L37 15 L26 23 L30 36 L20 28 L10 36 L14 23 L3 15 L16 15 Z"] },
  strike: { viewBox: "0 0 200 20", paths: ["M4 14 C 50 6, 110 16, 196 6"], stretch: true },
  squiggle: { viewBox: "0 0 120 20", paths: ["M4 10 q 10 -10 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 16 0"], stretch: true },
};

export function Scribble({ kind, className = "", color = "var(--color-sunny)", strokeWidth = 5 }: ScribbleProps) {
  const shape = SHAPES[kind];
  return (
    <svg
      className={`scribble pointer-events-none ${className}`}
      viewBox={shape.viewBox}
      preserveAspectRatio={shape.stretch ? "none" : undefined}
      fill="none"
      aria-hidden="true"
    >
      {shape.paths.map((d) => (
        <path
          key={d}
          d={d}
          pathLength={1}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect={shape.stretch ? "non-scaling-stroke" : undefined}
        />
      ))}
    </svg>
  );
}
