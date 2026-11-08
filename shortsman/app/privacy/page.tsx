import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { UMAMI_ID } from "@/lib/analytics";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy · Shortsman",
  description: "What happens to the text you paste into Shortsman, in plain language.",
};

// Keep this page in sync with the real data flow (app/api/shorten/route.ts, lib/limits, analytics).
const LAST_UPDATED = "November 7, 2026";

export default function PrivacyPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col px-4 sm:px-6">
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-2xl py-10 sm:py-16">
        <p className="font-hand text-xl text-denim-dark">the longer version (we know, ironic)</p>
        <h1 className="mt-1 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">Privacy</h1>
        <p className="mt-2 text-sm text-ink-soft">Last updated {LAST_UPDATED}</p>

        <div className="mt-10 flex flex-col gap-10 text-lg leading-relaxed [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-2">
          <section>
            <h2>What happens when you hit Shorten</h2>
            <ul>
              <li>Your text goes from your browser to our server over HTTPS.</li>
              <li>
                Our server sends it to <strong>Groq</strong>, the AI provider that writes the short version, and sends
                the answer back to you.
              </li>
              <li>
                We don&apos;t store your text or the answer. There&apos;s no database and no history, and our code keeps
                the text out of our logs.
              </li>
            </ul>
          </section>

          <section>
            <h2>What Groq does with it</h2>
            <p>
              Groq processes your text to generate the answer, under its own terms. Groq states that it doesn&apos;t
              retain inference requests by default, with some exceptions. See{" "}
              <a href={SITE.groqDataUrl} target="_blank" rel="noopener noreferrer">
                Groq&apos;s data page
              </a>{" "}
              and{" "}
              <a href={SITE.groqPrivacyUrl} target="_blank" rel="noopener noreferrer">
                privacy policy
              </a>{" "}
              for the details. We can&apos;t make promises on Groq&apos;s behalf.
            </p>
          </section>

          <section>
            <h2>What we do keep</h2>
            <ul>
              <li>
                <strong>Rate-limit counters.</strong> To stop abuse, we count requests per visitor using a one-way,
                salted hash of your IP address, never the IP itself. The counters expire within a day.
              </li>
              <li>
                <strong>Usage totals.</strong> We count how many AI tokens we use per model so we stay within our
                limits. These numbers aren&apos;t linked to you.
              </li>
              <li>
                <strong>Hosting logs.</strong> Like any website, our host keeps standard request logs (such as IP
                address, time and page). They don&apos;t include the text you paste.
              </li>
              <li>
                <strong>Your size choice.</strong> Your browser remembers whether you last picked S, M or L. That stays
                on your device.
              </li>
            </ul>
          </section>

          {UMAMI_ID && (
            <section>
              <h2>Analytics</h2>
              <p>
                We use privacy-friendly, cookieless analytics to count things like visits and button clicks, so we know
                whether Shortsman is useful. Analytics events never include the text you paste or the answers. No
                cookies, no ad tracking, no selling data. We also count anonymous 👍/👎 votes on answers.
              </p>
            </section>
          )}

          <section>
            <h2>Please don&apos;t paste secrets</h2>
            <p>
              Shortsman is built for AI answers and study notes. Don&apos;t paste passwords, API keys, or personal or
              confidential information you wouldn&apos;t want a third-party AI provider to process.
            </p>
          </section>

          {SITE.contactEmail && (
            <section>
              <h2>Questions?</h2>
              <p>
                Email <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>.
              </p>
            </section>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
