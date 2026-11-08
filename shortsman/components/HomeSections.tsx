import Link from "next/link";
import { EXAMPLES } from "@/lib/examples";
import { countWords } from "@/lib/presets";
import { SITE } from "@/lib/site";
import { buttonClass } from "./button";
import { Mascot } from "./Mascot";
import { Scribble } from "./Scribble";
import { TryExampleButton } from "./TryExampleButton";

function SectionHeading({ kicker, title, id }: { kicker: string; title: string; id: string }) {
  return (
    <div className="mb-8 flex flex-col items-start gap-1">
      <p className="font-hand text-xl text-denim-dark">{kicker}</p>
      <h2 id={id} className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
        {title}
      </h2>
    </div>
  );
}

export function BeforeAfter() {
  return (
    <section aria-labelledby="before-after" className="py-14 sm:py-20">
      <SectionHeading kicker="see the snip" title="Before & after" id="before-after" />
      <div className="grid gap-6 lg:grid-cols-3">
        {EXAMPLES.map((ex) => {
          const before = countWords(ex.before);
          const after = countWords(ex.after);
          return (
            <article key={ex.id} className="flex flex-col gap-4 rounded-card border-2 border-ink bg-white p-5 shadow-tactile">
              <p className="self-start rounded-full bg-sunny px-3 py-0.5 text-sm font-semibold">{ex.audience}</p>

              <div>
                <p className="mb-1 text-xs font-semibold tracking-wide text-ink-soft uppercase">
                  Before · {before} words
                </p>
                <div className="relative">
                  <p className="line-clamp-5 text-sm text-ink-soft">{ex.before}</p>
                  <Scribble kind="strike" className="absolute top-1/2 left-0 h-4 w-full -translate-y-1/2" color="var(--color-ink-soft)" strokeWidth={2.5} />
                </div>
              </div>

              <div className="relative rounded-card bg-sunny-tint p-4">
                <p className="mb-1 flex items-center gap-1 text-xs font-semibold tracking-wide text-denim-dark uppercase">
                  After · {after} words
                  <Scribble kind="star" className="size-4" color="var(--color-denim)" strokeWidth={3} />
                </p>
                <p className="font-medium">{ex.after}</p>
              </div>

              <div className="mt-auto flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-ink-soft">{Math.round((1 - after / before) * 100)}% shorter</p>
                <TryExampleButton id={ex.id} text={ex.before} preset={ex.preset} label={ex.audience} />
              </div>
            </article>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-ink-soft">These are real Shortsman outputs. Results vary a little each time.</p>
    </section>
  );
}

const USE_CASES = [
  { title: "Students", line: "Turn a textbook-length explanation into the bit you'll actually remember.", icon: "book" },
  { title: "Developers", line: "Keep the command and the caveat. Skip the pep talk.", icon: "code" },
  { title: "Work", line: "Condense AI drafts into something you can paste into Slack.", icon: "briefcase" },
  { title: "Everyone", line: "Asked a simple question? Get a simple answer.", icon: "bubble" },
] as const;

function Doodle({ icon }: { icon: (typeof USE_CASES)[number]["icon"] }) {
  const paths: Record<typeof icon, string[]> = {
    book: ["M6 8 q10 -4 18 2 v26 q-8 -6 -18 -2 z", "M24 10 q8 -6 18 -2 v26 q-10 -4 -18 2"],
    code: ["M16 12 l-10 12 l10 12", "M32 12 l10 12 l-10 12", "M27 8 l-6 32"],
    briefcase: ["M6 16 h36 v22 h-36 z", "M17 16 v-6 h14 v6", "M6 25 h36"],
    bubble: ["M8 10 h32 q4 0 4 4 v14 q0 4 -4 4 h-18 l-8 8 v-8 h-6 q-4 0 -4 -4 v-14 q0 -4 4 -4 z"],
  };
  return (
    <svg viewBox="0 0 48 48" className="size-12" fill="none" aria-hidden="true">
      {paths[icon].map((d) => (
        <path key={d} d={d} stroke="var(--color-ink)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill={d === paths[icon][0] ? "var(--color-sunny)" : "none"} />
      ))}
    </svg>
  );
}

export function UseCases() {
  return (
    <section aria-labelledby="use-cases" className="py-14 sm:py-20">
      <SectionHeading kicker="who it's for" title="Anyone drowning in words" id="use-cases" />
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {USE_CASES.map((u) => (
          <li key={u.title} className="flex flex-col gap-3 rounded-card border-2 border-ink bg-white p-5">
            <Doodle icon={u.icon} />
            <h3 className="font-display text-xl font-bold">{u.title}</h3>
            <p className="text-ink-soft">{u.line}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PrivacyNote() {
  return (
    <section id="privacy" aria-labelledby="privacy-heading" className="scroll-mt-6 py-14 sm:py-20">
      <div className="relative rounded-card border-2 border-ink bg-sunny-tint p-6 sm:p-10">
        <SectionHeading kicker="the short version" title="Your text, your business" id="privacy-heading" />
        <ul className="grid gap-4 text-lg lg:grid-cols-3">
          <li>
            <strong className="font-display">We don&apos;t save what you paste.</strong>{" "}
            <span className="text-ink-soft">No database, no history, and it&apos;s kept out of our logs.</span>
          </li>
          <li>
            <strong className="font-display">Groq does the shortening.</strong>{" "}
            <span className="text-ink-soft">
              Your text is sent to our AI provider, Groq, to get an answer.{" "}
              <a href={SITE.groqDataUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                How Groq handles data
              </a>
              .
            </span>
          </li>
          <li>
            <strong className="font-display">No accounts.</strong>{" "}
            <span className="text-ink-soft">Nothing to sign up for. Please don&apos;t paste passwords or secrets anyway.</span>
          </li>
        </ul>
        <Link href="/privacy" className={buttonClass("ghost", "md", "mt-6 -ml-3")}>
          Read the full privacy note
        </Link>
      </div>
    </section>
  );
}

export function ClosingCta() {
  return (
    <section aria-labelledby="closing" className="flex flex-col items-center gap-6 py-16 text-center sm:py-24">
      <Mascot pose="wave" className="w-28 sm:w-32" />
      <h2 id="closing" className="font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
        Less blah.{" "}
        <span className="relative inline-block">
          More aha.
          <Scribble kind="underline" className="absolute -bottom-2 left-0 h-3 w-full" strokeWidth={6} />
        </span>
      </h2>
      <p className="max-w-md text-lg text-ink-soft">Paste the long one. Keep the point. Get back to work.</p>
      <a href="#tool" className={buttonClass("primary", "lg")}>
        Shorten something now
      </a>
    </section>
  );
}
