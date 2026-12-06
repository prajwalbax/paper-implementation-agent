import { ReceiptList } from "@/components/ReceiptList";
import { UploadCard } from "@/components/UploadCard";

export default function Home() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-16">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Snap a receipt. Get a spreadsheet.</h1>
      <p className="mt-3 max-w-xl text-ink-soft">
        Photograph a bill or GST invoice. We read the vendor, GSTIN, items and tax split, check that the numbers add up, and
        give you a clean Excel or CSV. No sign-up needed.
      </p>
      <div className="mt-8">
        <UploadCard />
      </div>
      <ol className="mt-8 grid gap-3 text-sm sm:grid-cols-3">
        {[
          ["1. Snap", "Take a photo or upload one."],
          ["2. Check", "We flag anything that doesn't add up, so you can fix it."],
          ["3. Download", "Excel or CSV, ready for your accountant."],
        ].map(([t, d]) => (
          <li key={t} className="rounded-card border border-line bg-card p-4">
            <p className="font-semibold">{t}</p>
            <p className="mt-1 text-ink-soft">{d}</p>
          </li>
        ))}
      </ol>
      <ReceiptList />
    </div>
  );
}
