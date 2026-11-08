import Link from "next/link";
import { SITE } from "@/lib/site";
import { buttonClass } from "./button";
import { LogoMark } from "./Logo";

export function SiteHeader() {
  return (
    <header className="flex items-center justify-between py-6">
      <a
        href="#main"
        className="sr-only rounded-full bg-ink px-4 py-2 font-semibold text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      <Link href="/" className="flex items-center gap-2 font-display text-xl font-bold">
        <LogoMark size={44} />
        Shortsman
      </Link>
      <Link href="/privacy" className={buttonClass("ghost", "md", "text-sm")}>
        Privacy
      </Link>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto flex flex-col items-center justify-between gap-3 border-t-2 border-ink/10 py-8 text-sm text-ink-soft sm:flex-row">
      <p className="flex items-center gap-2">
        <LogoMark size={28} />© 2026 Shortsman · {SITE.tagline}
      </p>
      <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-1">
        <Link href="/privacy" className={buttonClass("ghost", "md", "text-sm text-ink-soft")}>
          Privacy
        </Link>
        {SITE.feedbackUrl && (
          <a href={SITE.feedbackUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("ghost", "md", "text-sm text-ink-soft")}>
            Feedback
          </a>
        )}
        <a href="https://groq.com" target="_blank" rel="noopener noreferrer" className={buttonClass("ghost", "md", "text-sm text-ink-soft")}>
          Powered by Groq
        </a>
      </nav>
    </footer>
  );
}
