"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { ReceiptView } from "@/lib/receipts";
import { formatINR } from "@/lib/validate/money";

export function ReceiptList() {
  const [receipts, setReceipts] = useState<ReceiptView[] | null>(null);

  useEffect(() => {
    api<{ receipts: ReceiptView[] }>("/api/receipts")
      .then((r) => setReceipts(r.receipts))
      .catch(() => setReceipts([]));
  }, []);

  if (!receipts?.length) return null;
  const confirmed = receipts.filter((r) => r.status === "confirmed");

  return (
    <section className="mt-10">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-semibold">Your receipts</h2>
        {confirmed.length > 0 && (
          <div className="flex gap-2 text-sm">
            <a href="/api/export?format=xlsx" download className="rounded-lg bg-brand px-3 py-2 font-medium text-white hover:bg-brand-dark">
              Download Excel ({confirmed.length})
            </a>
            <a href="/api/export?format=csv" download className="rounded-lg border border-line bg-card px-3 py-2 font-medium hover:border-brand">
              CSV
            </a>
          </div>
        )}
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
        {receipts.map((r) => {
          const errors = r.flags.filter((f) => f.severity === "error").length;
          return (
            <li key={r.id}>
              <Link href={`/r/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-paper">
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.data.vendor_name ?? "Unknown vendor"}</p>
                  <p className="text-sm text-ink-soft">{r.data.invoice_date ?? "No date"}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="tabular font-medium">{formatINR(r.data.total)}</span>
                  {r.status === "confirmed" ? (
                    <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-medium text-brand-dark">Saved</span>
                  ) : errors ? (
                    <span className="rounded-full bg-error-tint px-2 py-0.5 text-xs font-medium text-error">Needs review</span>
                  ) : (
                    <span className="rounded-full bg-warn-tint px-2 py-0.5 text-xs font-medium text-warn">Draft</span>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      {confirmed.length === 0 && <p className="mt-2 text-sm text-ink-soft">Confirm a receipt to include it in the download.</p>}
    </section>
  );
}
