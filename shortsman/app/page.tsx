import { buttonClass } from "@/components/button";
import {
  BeforeAfter,
  ClosingCta,
  PrivacyNote,
  UseCases,
} from "@/components/HomeSections";
import { Mascot } from "@/components/Mascot";
import { Scribble } from "@/components/Scribble";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { ShortenTool } from "@/components/ShortenTool";

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col px-4 sm:px-6">
      <SiteHeader />
      <main id="main" className="flex flex-col">
        <section className="grid items-center gap-8 pt-6 pb-10 md:grid-cols-[1.4fr_1fr] md:pt-14 md:pb-16">
          <div className="flex flex-col items-start gap-6">
            <p className="font-hand text-2xl text-denim-dark">
              less blah. more aha.
            </p>
            <h1 className="font-display text-[2.6rem] leading-[1.05] font-extrabold tracking-tight sm:text-6xl">
              Long answers? Put them in{" "}
              <span className="relative inline-block whitespace-nowrap">
                Shorts
                <Scribble
                  kind="underline"
                  className="absolute -bottom-2 left-0 h-3 w-full"
                  strokeWidth={6}
                />
              </span>
              .
            </h1>
            <p className="max-w-xl text-lg text-ink-soft sm:text-xl">
              Turn overexplained AI responses into clear, concise answers in
              seconds.
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <a href="#tool" className={buttonClass("primary", "lg")}>
                Try Shortsman
              </a>
              <span className="relative font-hand text-xl text-ink-soft">
                free · no sign-up
                <Scribble
                  kind="arrow-down"
                  className="absolute top-full left-1/3 hidden h-16 w-8 md:block"
                  color="var(--color-ink-soft)"
                  strokeWidth={3}
                />
              </span>
            </div>
          </div>

          <div className="relative mx-auto -order-1 w-40 sm:w-48 md:order-none md:w-full md:max-w-[340px]">
            <Mascot className="w-full" />
            <Scribble
              kind="star"
              className="absolute top-2 -left-2 size-8 md:size-10"
            />
            <Scribble
              kind="star"
              className="absolute top-1/3 -right-1 size-5 md:size-7"
              color="var(--color-denim)"
              strokeWidth={4}
            />
            <p className="absolute right-0 -bottom-2 hidden translate-x-1/4 rotate-[-6deg] font-hand text-lg leading-tight text-ink-soft md:block">
              long shorts,
              <br />
              short answers
            </p>
          </div>
        </section>

        <section
          id="tool"
          className="scroll-mt-6 rounded-card border-2 border-ink bg-paper p-5 shadow-tactile sm:p-8"
        >
          <ShortenTool />
        </section>

        <BeforeAfter />
        <UseCases />
        <PrivacyNote />
        <ClosingCta />
      </main>
      <SiteFooter />
    </div>
  );
}
