"use client";

import { useState } from "react";

export function ImageViewer({ src, expiresAt, onDeleteImage }: { src: string | null; expiresAt: string | null; onDeleteImage: () => void }) {
  const [zoom, setZoom] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [now] = useState(() => Date.now());

  if (!src) {
    return (
      <div className="grid h-64 place-items-center rounded-card border border-line bg-card p-6 text-center text-sm text-ink-soft lg:h-[70vh]">
        The photo has been deleted. The extracted data is kept.
      </div>
    );
  }
  const hoursLeft = expiresAt ? Math.max(0, Math.round((new Date(expiresAt).getTime() - now) / 3_600_000)) : null;

  return (
    <div className="flex flex-col gap-2">
      <div className={`overflow-auto rounded-card border border-line bg-ink/90 ${zoom ? "h-[70vh] cursor-zoom-out" : "h-80 cursor-zoom-in lg:h-[70vh]"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="Uploaded receipt"
          onClick={() => setZoom((z) => !z)}
          style={{ transform: `rotate(${rotation}deg)` }}
          className={`mx-auto transition-transform ${zoom ? "max-w-none w-[200%]" : "h-full w-full object-contain"}`}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex gap-2">
          <button type="button" onClick={() => setZoom((z) => !z)} className="rounded-md border border-line bg-card px-3 py-1.5 hover:border-brand">
            {zoom ? "Fit" : "Zoom"}
          </button>
          <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)} className="rounded-md border border-line bg-card px-3 py-1.5 hover:border-brand">
            Rotate
          </button>
        </div>
        <div className="flex items-center gap-2 text-ink-soft">
          {hoursLeft != null && <span suppressHydrationWarning>Photo auto-deletes in ~{hoursLeft}h</span>}
          <button type="button" onClick={onDeleteImage} className="text-error underline-offset-2 hover:underline">
            Delete now
          </button>
        </div>
      </div>
    </div>
  );
}
