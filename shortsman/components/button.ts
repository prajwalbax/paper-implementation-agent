// Tactile button styles: ink border, offset shadow, lifts on hover and presses in on click.
// A class helper rather than a component, so it works on <button>, <a> and <Link> alike.

type Variant = "primary" | "secondary" | "ghost";
type Size = "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold select-none " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const TACTILE =
  "border-2 border-ink shadow-tactile " +
  "motion-safe:transition-[transform,box-shadow] motion-safe:duration-100 " +
  "hover:-translate-x-px hover:-translate-y-px hover:shadow-[5px_5px_0_var(--color-ink)] " +
  "active:translate-x-0.5 active:translate-y-0.5 active:shadow-tactile-pressed " +
  "disabled:translate-0 disabled:shadow-none";

const VARIANTS: Record<Variant, string> = {
  primary: `${TACTILE} bg-denim text-white`,
  secondary: `${TACTILE} bg-white text-ink`,
  ghost: "text-ink underline underline-offset-4 decoration-2 hover:decoration-denim disabled:no-underline",
};

const SIZES: Record<Size, string> = {
  md: "min-h-11 px-5",
  lg: "min-h-12 px-7 py-3 text-lg",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = ""): string {
  const sizing = variant === "ghost" ? "min-h-11 px-3" : SIZES[size];
  return `${BASE} ${VARIANTS[variant]} ${sizing} ${extra}`.trim();
}
