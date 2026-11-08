"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  DEFAULT_PRESET,
  MAX_INPUT_CHARS,
  MIN_INPUT_WORDS,
  PRESETS,
  countWords,
  getPreset,
  wordCeiling,
  type PresetId,
  type ShortenErrorCode,
  type ShortenResponse,
} from "@/lib/presets";
import { inputBucket, latencyBucket, markReturning, track } from "@/lib/analytics";
import { PREFILL_EVENT, type PrefillDetail } from "@/lib/prefill";
import { SITE } from "@/lib/site";
import { buttonClass } from "./button";
import { Mascot } from "./Mascot";
import { ShortsIcon } from "./ShortsIcon";

type Result = { output: string; inWords: number; outWords: number; unchanged?: boolean };

type Status =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; result: Result; source: { text: string; preset: PresetId } }
  | {
      kind: "error";
      code: ShortenErrorCode | "NETWORK";
      message: string;
      retryAfter?: number;
      /** When the error arrived, so the countdown starts from the right moment. */
      at: number;
    };

const PRESET_KEY = "shortsman:preset";
const CLIENT_TIMEOUT_MS = 20_000;
// Waits longer than this are "come back later", not a countdown.
const COUNTDOWN_MAX_S = 60;

// Bigger shorts, longer answer.
const SHORTS_SCALE: Record<PresetId, string> = {
  s: "scale-50",
  m: "scale-75",
  l: "scale-100",
};

const noopSubscribe = () => () => {};

function readSavedPreset(): PresetId | null {
  try {
    const saved = localStorage.getItem(PRESET_KEY);
    return PRESETS.some((p) => p.id === saved) ? (saved as PresetId) : null;
  } catch {
    return null;
  }
}

/** Seconds left on a retry countdown that started at `startedAt`, ticking once a second. */
function useCountdown(startedAt: number | undefined, seconds: number | undefined): number {
  const [now, setNow] = useState(0);
  const retryAt = startedAt !== undefined && seconds ? startedAt + seconds * 1000 : undefined;
  useEffect(() => {
    if (!retryAt) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= retryAt) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [retryAt]);
  if (!retryAt || startedAt === undefined) return 0;
  // Before the first tick, `now` may predate the error; count from when it arrived.
  return Math.max(0, Math.ceil((retryAt - Math.max(now, startedAt)) / 1000));
}

export function ShortenTool() {
  const [text, setText] = useState("");
  const savedPreset = useSyncExternalStore(noopSubscribe, readSavedPreset, () => null);
  const [chosenPreset, setPreset] = useState<PresetId | null>(null);
  const preset = chosenPreset ?? savedPreset ?? DEFAULT_PRESET;
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const [sharing, setSharing] = useState(false);
  const [pasteHint, setPasteHint] = useState("");
  const outputRef = useRef<HTMLHeadingElement>(null);
  const outputTextRef = useRef<HTMLParagraphElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Example cards elsewhere on the page can load text into the tool.
  useEffect(() => {
    const onPrefill = (e: Event) => {
      const { text: next, preset: nextPreset } = (e as CustomEvent<PrefillDetail>).detail;
      setText(next);
      if (nextPreset) setPreset(nextPreset);
      setStatus({ kind: "idle" });
      setCopyState("idle");
      inputRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener(PREFILL_EVENT, onPrefill);
    return () => window.removeEventListener(PREFILL_EVENT, onPrefill);
  }, []);

  const error = status.kind === "error" ? status : undefined;
  const waitSeconds = useCountdown(error?.at, error?.retryAfter);
  // Long waits (daily quota) aren't a countdown; short ones (busy, per-minute limit) are.
  const longWait = (error?.retryAfter ?? 0) > COUNTDOWN_MAX_S;
  const coolingDown = waitSeconds > 0 && !longWait;

  const words = countWords(text);
  const chars = text.length;
  const tooLong = chars > MAX_INPUT_CHARS;
  const tooShort = words > 0 && words < MIN_INPUT_WORDS;
  const loading = status.kind === "loading";
  const outOfQuota = error?.code === "QUOTA" && longWait;
  const canSubmit = words >= MIN_INPUT_WORDS && !tooLong && !loading && !coolingDown && !outOfQuota;
  const stale =
    status.kind === "done" && (status.source.text !== text || status.source.preset !== preset);

  function choosePreset(id: PresetId) {
    setPreset(id);
    try {
      localStorage.setItem(PRESET_KEY, id);
    } catch {}
  }

  async function shorten(regenerate = false) {
    if (!canSubmit) return;
    const source = { text, preset };
    setStatus({ kind: "loading" });
    setCopyState("idle");
    setVote(null);
    track({ name: "shorten_click", data: { preset, input: inputBucket(words), regenerate } });
    const started = performance.now();
    try {
      const res = await fetch("/api/shorten", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, preset, regenerate }),
        signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
      });
      const data = (await res.json()) as ShortenResponse;
      if (data.ok) {
        const { output, inWords, outWords, unchanged } = data;
        setStatus({ kind: "done", result: { output, inWords, outWords, unchanged }, source });
        requestAnimationFrame(() => outputRef.current?.focus());
        track({
          name: "shorten_success",
          data: {
            preset,
            latency: latencyBucket(performance.now() - started),
            unchanged: Boolean(unchanged),
            returning: markReturning(),
          },
        });
      } else {
        track({ name: "shorten_error", data: { code: data.code } });
        setStatus({
          kind: "error",
          code: data.code,
          message: data.message,
          retryAfter: data.retryAfter,
          at: Date.now(),
        });
      }
    } catch (err) {
      const timedOut = err instanceof Error && err.name === "TimeoutError";
      track({ name: "shorten_error", data: { code: timedOut ? "TIMEOUT" : "NETWORK" } });
      setStatus({
        kind: "error",
        code: "NETWORK",
        at: Date.now(),
        message: timedOut
          ? "That took too long. Try again?"
          : "Couldn't reach Shortsman. Check your connection?",
      });
    }
  }

  async function copy() {
    if (status.kind !== "done") return;
    track({ name: "copy_click", data: { preset: status.source.preset } });
    try {
      await navigator.clipboard.writeText(status.result.output);
      setCopyState("copied");
      setTimeout(() => setCopyState("idle"), 2000);
    } catch {
      // Clipboard blocked: select the text so a manual copy is one keystroke away.
      const el = outputTextRef.current;
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      }
      setCopyState("failed");
    }
  }

  async function paste() {
    setPasteHint("");
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setText(clip);
      else setPasteHint("Clipboard's empty.");
    } catch {
      setPasteHint("Couldn't read the clipboard. Long-press or Ctrl+V to paste.");
    }
    inputRef.current?.focus();
  }

  // Builds the PNG in the browser; the user chooses whether to share or save it.
  async function shareCard() {
    if (status.kind !== "done" || sharing) return;
    setSharing(true);
    try {
      const { output, inWords, outWords } = status.result;
      const { drawShareCard, shareOrDownload } = await import("@/lib/shareCard");
      const outcome = await shareOrDownload(await drawShareCard(output, inWords, outWords));
      if (outcome !== "cancelled") track({ name: "share_card", data: { preset: status.source.preset } });
    } catch {
      // Canvas unavailable: the Copy button still works.
    } finally {
      setSharing(false);
    }
  }

  function sendFeedback(v: "up" | "down") {
    if (status.kind !== "done" || vote) return;
    setVote(v);
    track({ name: "feedback", data: { vote: v, preset: status.source.preset } });
  }

  function clearAll() {
    setText("");
    setStatus({ kind: "idle" });
    setCopyState("idle");
    setPasteHint("");
    inputRef.current?.focus();
  }

  const inputHint = tooLong
    ? "Whoa, that's a novel. Trim it a little."
    : tooShort
      ? "Already in shorts 🩳"
      : pasteHint;

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="input" className="font-display font-bold">
            Your long text
          </label>
          <div className="flex gap-1 text-sm">
            <button type="button" onClick={paste} disabled={loading} className={buttonClass("ghost")}>
              Paste
            </button>
            {text && (
              <button
                type="button"
                onClick={() => setText("")}
                disabled={loading}
                className={buttonClass("ghost")}
              >
                Clear text
              </button>
            )}
          </div>
        </div>
        <textarea
          id="input"
          ref={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPasteHint("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              shorten();
            }
          }}
          rows={9}
          readOnly={loading}
          placeholder="Paste that wall of text here…"
          aria-describedby="input-count input-hint"
          aria-invalid={tooLong || undefined}
          className={`min-h-56 w-full resize-y rounded-card border-2 bg-white p-4 text-base placeholder:text-ink-soft/70 read-only:opacity-60 ${tooLong ? "border-error" : "border-ink"}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <span id="input-count" className={tooLong ? "font-semibold text-error" : "text-ink-soft"}>
            {words.toLocaleString()} words · {chars.toLocaleString()} / {MAX_INPUT_CHARS.toLocaleString()} chars
          </span>
          <span id="input-hint" className={tooLong ? "text-error" : "text-ink-soft"} aria-live="polite">
            {inputHint}
          </span>
        </div>

        <fieldset disabled={loading} className="flex flex-col items-center gap-2 disabled:opacity-60">
          <legend className="mb-1 w-full text-center font-hand text-xl text-denim-dark">
            pick your size
          </legend>
          <div className="flex h-24 items-end justify-center">
            <ShortsIcon
              className={`w-28 origin-bottom motion-safe:transition-transform motion-safe:duration-300 ${SHORTS_SCALE[preset]}`}
            />
          </div>
          <div className="grid w-full max-w-xs grid-cols-3 overflow-hidden rounded-full border-2 border-ink bg-white">
            {PRESETS.map((p) => (
              <label
                key={p.id}
                className="cursor-pointer border-ink py-2 text-center font-display text-lg font-bold not-last:border-r-2 has-checked:bg-sunny has-focus-visible:outline-3 has-focus-visible:-outline-offset-4 has-focus-visible:outline-denim-dark"
              >
                <input
                  type="radio"
                  name="preset"
                  value={p.id}
                  checked={preset === p.id}
                  onChange={() => choosePreset(p.id)}
                  aria-label={`${p.name}: ${p.blurb}`}
                  className="sr-only"
                />
                {p.label}
              </label>
            ))}
          </div>
          <p className="text-sm text-ink-soft" aria-live="polite">
            <span className="font-semibold text-ink">{getPreset(preset).blurb}</span>
            {words >= MIN_INPUT_WORDS && !tooLong && <> · up to {wordCeiling(preset, words)} words</>}
          </p>
        </fieldset>

        <button
          type="button"
          onClick={() => shorten()}
          disabled={!canSubmit}
          className={buttonClass("primary", "lg")}
        >
          {loading && <Spinner />}
          {loading ? "Snipping…" : coolingDown ? `Wait ${waitSeconds}s` : "Shorten it"}
        </button>
        <p className="hidden text-center text-xs text-ink-soft sm:block">
          or press <kbd className="font-sans font-semibold">Ctrl</kbd>/<kbd className="font-sans font-semibold">⌘</kbd> +{" "}
          <kbd className="font-sans font-semibold">Enter</kbd>
        </p>
      </div>

      <section
        aria-labelledby="output-heading"
        aria-busy={loading}
        className="flex min-h-56 scroll-mt-6 flex-col gap-4 rounded-card border-2 border-ink bg-sunny-tint p-5"
      >
        <h2 id="output-heading" ref={outputRef} tabIndex={-1} className="font-display font-bold outline-none">
          In shorts
        </h2>

        {status.kind === "idle" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-ink-soft">
            <Mascot className="w-20 opacity-80" />
            <p>Your shorter answer lands here.</p>
          </div>
        )}

        {status.kind === "loading" && (
          <div className="flex flex-1 items-center gap-4">
            <span className="sr-only" role="status">
              Shortening…
            </span>
            <Mascot pose="working" className="w-20 shrink-0" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-5 w-11/12 rounded bg-sunny/70 motion-safe:animate-pulse" />
              <div className="h-5 w-2/3 rounded bg-sunny/70 motion-safe:animate-pulse" />
            </div>
          </div>
        )}

        {status.kind === "error" &&
          (outOfQuota ? (
            <div role="alert" className="fade-in flex flex-1 flex-col items-center justify-center gap-2 text-center">
              <Mascot className="w-20" />
              <p className="font-display text-lg font-bold">Shortsman is on a snack break 🥪</p>
              <p className="text-ink-soft">{status.message}</p>
            </div>
          ) : (
            <div role="alert" className="fade-in flex flex-1 items-center gap-4">
              <Mascot pose="oops" className="w-20 shrink-0" />
              <div className="flex flex-col items-start gap-2">
                <p className="font-semibold text-error">{status.message}</p>
                {status.code !== "INVALID" && status.code !== "CONFIG" && !longWait && (
                  <button
                    type="button"
                    onClick={() => shorten()}
                    disabled={!canSubmit}
                    className={buttonClass("ghost", "md", "-ml-3")}
                  >
                    {coolingDown ? `Try again in ${waitSeconds}s` : "Try again"}
                  </button>
                )}
              </div>
            </div>
          ))}

        {status.kind === "done" && (
          <div className="fade-in flex flex-1 flex-col gap-4">
            <p ref={outputTextRef} className="text-lg leading-relaxed sm:text-xl">
              {status.result.output}
            </p>
            <p className="text-sm text-ink-soft">
              {status.result.unchanged
                ? "Already short enough, so we left it alone."
                : `${status.result.inWords} → ${status.result.outWords} words`}
            </p>
            {stale && (
              <p className="text-sm font-semibold text-denim-dark">
                You changed the text or size. Shorten again to update.
              </p>
            )}
            <div className="mt-auto flex flex-wrap gap-2">
              <button type="button" onClick={copy} className={buttonClass("primary")}>
                {copyState === "copied" ? "Copied!" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => shorten(true)}
                disabled={!canSubmit}
                className={buttonClass("secondary")}
              >
                Regenerate
              </button>
              {!status.result.unchanged && (
                <button type="button" onClick={shareCard} disabled={sharing} className={buttonClass("secondary")}>
                  {sharing ? "Drawing…" : "Share card"}
                </button>
              )}
              <button type="button" onClick={clearAll} className={buttonClass("ghost")}>
                Clear
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
              {vote ? (
                <p role="status">
                  Thanks for the feedback!
                  {vote === "down" && SITE.feedbackUrl && (
                    <>
                      {" "}
                      <a href={SITE.feedbackUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                        Tell us what went wrong
                      </a>
                    </>
                  )}
                </p>
              ) : (
                <>
                  <span id="feedback-label">Was this good?</span>
                  <div role="group" aria-labelledby="feedback-label" className="flex gap-1">
                    <button type="button" onClick={() => sendFeedback("up")} aria-label="Yes, good answer" className="size-11 rounded-full text-xl hover:bg-sunny/60">
                      👍
                    </button>
                    <button type="button" onClick={() => sendFeedback("down")} aria-label="No, not good" className="size-11 rounded-full text-xl hover:bg-sunny/60">
                      👎
                    </button>
                  </div>
                </>
              )}
            </div>
            {copyState === "failed" && (
              <p className="text-sm text-ink-soft">Couldn&apos;t copy automatically. It&apos;s selected: press Ctrl+C (⌘+C).</p>
            )}
            <span className="sr-only" aria-live="polite">
              {copyState === "copied" ? "Copied to clipboard. Go be brilliant." : ""}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="size-4 motion-safe:animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
