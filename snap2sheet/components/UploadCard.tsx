"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api, ApiError } from "@/lib/client";
import type { ReceiptView } from "@/lib/receipts";

const MAX_MB = 10;
const STEPS = ["Uploading photo…", "Reading the receipt…", "Checking the numbers…"];

export function UploadCard() {
  const router = useRouter();
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    setError(null);
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`That photo is over ${MAX_MB} MB. Try a smaller one.`);
      return;
    }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      setError("Please choose a JPG, PNG or WebP image.");
      return;
    }
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    setStep(0);
    const timers = [setTimeout(() => setStep(1), 800), setTimeout(() => setStep(2), 6000)];
    try {
      const form = new FormData();
      form.append("image", file);
      const { receipt } = await api<{ receipt: ReceiptView }>("/api/receipts", { method: "POST", body: form });
      router.push(`/r/${receipt.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Upload failed. Check your connection and try again.");
      setBusy(false);
      setPreview(null);
    } finally {
      timers.forEach(clearTimeout);
      if (cameraRef.current) cameraRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        upload(e.dataTransfer.files[0]);
      }}
      className={`rounded-card border-2 border-dashed bg-card p-6 text-center transition sm:p-10 ${
        dragging ? "border-brand bg-brand-tint" : "border-line"
      }`}
    >
      {busy ? (
        <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="max-h-56 rounded-lg object-contain opacity-80" />
          )}
          <div className="h-1.5 w-56 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-brand transition-all duration-700" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
          <p className="font-medium">{STEPS[step]}</p>
          <p className="text-sm text-ink-soft">Usually takes 5–15 seconds.</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <p className="text-lg font-semibold">Add a receipt or invoice</p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="rounded-lg bg-brand px-5 py-3 font-medium text-white hover:bg-brand-dark sm:hidden"
            >
              Take a photo
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="rounded-lg border border-ink/15 bg-card px-5 py-3 font-medium hover:border-brand max-sm:order-last sm:bg-brand sm:text-white sm:hover:bg-brand-dark"
            >
              Choose an image
            </button>
          </div>
          <p className="hidden text-sm text-ink-soft sm:block">or drag and drop it here · JPG, PNG or WebP up to {MAX_MB} MB</p>
          <input
            ref={cameraRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => upload(e.target.files?.[0])}
          />
          <input
            ref={fileRef}
            data-testid="file-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => upload(e.target.files?.[0])}
          />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-error-tint px-3 py-2 text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
