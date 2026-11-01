export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-6">
        <span className="font-display text-xl font-bold">Shortsman</span>
        <a href="#privacy" className="text-sm font-medium underline-offset-4 hover:underline">
          Privacy
        </a>
      </header>

      <section className="flex flex-col items-start gap-6 py-14 sm:py-24">
        <p className="font-hand text-2xl text-orange-dark" aria-hidden="true">
          less blah. more aha.
        </p>
        <h1 className="font-display text-4xl leading-tight font-extrabold sm:text-6xl">
          Long answers? Put them in{" "}
          <span className="relative inline-block">
            Shorts
            <ScribbleUnderline />
          </span>
          .
        </h1>
        <p className="max-w-xl text-lg text-ink-soft">
          Turn overexplained AI responses into clear, concise answers in seconds.
        </p>
        <a
          href="#tool"
          className="rounded-full border-2 border-ink bg-orange px-6 py-3 font-semibold text-ink shadow-tactile transition-[transform,box-shadow] active:translate-x-0.5 active:translate-y-0.5 active:shadow-tactile-pressed"
        >
          Try Shortsman
        </a>
      </section>

      <section
        id="tool"
        className="mb-16 rounded-card border-2 border-ink bg-sunny-tint p-6 shadow-tactile"
      >
        <p className="font-display text-lg font-bold">The shortener is getting its scissors sharpened.</p>
        <p className="text-ink-soft">Coming very soon. Probably sooner than this sentence took to read.</p>
      </section>
    </main>
  );
}

function ScribbleUnderline() {
  return (
    <svg
      className="scribble absolute -bottom-2 left-0 h-3 w-full"
      viewBox="0 0 200 12"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M2 8 C 40 2, 80 11, 120 5 S 180 4, 198 7"
        pathLength={1}
        fill="none"
        stroke="var(--color-sunny)"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}
