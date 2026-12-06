"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client";
import type { ReceiptView } from "@/lib/receipts";
import { DOCUMENT_TYPES, PAYMENT_MODES, type Flag, type ReceiptData } from "@/lib/schema";
import { formatINR, normalizeMoney, normalizeNumber, sum } from "@/lib/validate/money";
import { ImageViewer } from "./ImageViewer";

// ---------- draft <-> data ----------

type ItemDraft = { description: string; hsn_sac: string; quantity: string; unit_price: string; amount: string; gst_rate: string };
type Draft = Omit<{ [K in keyof ReceiptData]: string }, "line_items"> & { line_items: ItemDraft[] };

const MONEY = new Set(["subtotal", "discount", "cgst", "sgst", "igst", "cess", "round_off", "total", "unit_price", "amount"]);
const NUMBER = new Set(["quantity", "gst_rate"]);

const s = (v: string | null) => v ?? "";

function toDraft(d: ReceiptData): Draft {
  const out = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(d)) out[k] = k === "line_items" ? null : s(v as string | null);
  out.line_items = d.line_items.map((li) => ({
    description: li.description,
    hsn_sac: s(li.hsn_sac),
    quantity: s(li.quantity),
    unit_price: s(li.unit_price),
    amount: s(li.amount),
    gst_rate: s(li.gst_rate),
  }));
  return out as Draft;
}

/** Returns data plus field-level input errors (values that can't be parsed). */
function fromDraft(dr: Draft): { data: ReceiptData; inputErrors: Record<string, string> } {
  const inputErrors: Record<string, string> = {};
  const conv = (path: string, key: string, raw: string): string | null => {
    const v = raw.trim();
    if (!v) return null;
    if (MONEY.has(key)) {
      const m = normalizeMoney(v);
      if (m == null) inputErrors[path] = "Enter an amount like 1234.50";
      return m;
    }
    if (NUMBER.has(key)) {
      const n = normalizeNumber(v);
      if (n == null) inputErrors[path] = "Enter a number";
      return n;
    }
    if (key === "invoice_date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) inputErrors[path] = "Pick a date";
    if (key.endsWith("gstin")) return v.toUpperCase().replace(/[\s-]/g, "");
    return v;
  };
  const data = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(dr)) {
    if (k === "line_items") continue;
    data[k] = conv(k, k, v as string);
  }
  data.document_type = dr.document_type || "receipt";
  data.currency = dr.currency || "INR";
  data.line_items = dr.line_items.map((li, i) => ({
    description: li.description.trim() || "Item",
    hsn_sac: conv(`line_items.${i}.hsn_sac`, "hsn_sac", li.hsn_sac),
    quantity: conv(`line_items.${i}.quantity`, "quantity", li.quantity),
    unit_price: conv(`line_items.${i}.unit_price`, "unit_price", li.unit_price),
    amount: conv(`line_items.${i}.amount`, "amount", li.amount),
    gst_rate: conv(`line_items.${i}.gst_rate`, "gst_rate", li.gst_rate),
  }));
  return { data: data as ReceiptData, inputErrors };
}

// ---------- field ----------

function ring(flags: Flag[], inputError?: string) {
  if (inputError || flags.some((f) => f.severity === "error")) return "border-error ring-2 ring-error/20 bg-error-tint/40";
  if (flags.length) return "border-warn ring-2 ring-warn/20 bg-warn-tint/40";
  return "border-line";
}

function FieldMessages({ flags, inputError }: { flags: Flag[]; inputError?: string }) {
  if (!inputError && !flags.length) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-xs">
      {inputError && <li className="text-error">{inputError}</li>}
      {flags.map((f) => (
        <li key={f.code} className={f.severity === "error" ? "text-error" : "text-warn"}>
          {f.message}
        </li>
      ))}
    </ul>
  );
}

interface FieldProps {
  label: string;
  path: string;
  value: string;
  onChange: (v: string) => void;
  onBlur: () => void;
  flags: Flag[];
  inputError?: string;
  type?: "text" | "money" | "date" | "number";
  className?: string;
}

function Field({ label, path, value, onChange, onBlur, flags, inputError, type = "text", className = "" }: FieldProps) {
  const id = `f-${path}`;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-ink-soft">
        {label}
      </label>
      <div className="relative">
        {type === "money" && <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-ink-soft">₹</span>}
        <input
          id={id}
          name={path}
          type={type === "date" ? "date" : "text"}
          inputMode={type === "money" || type === "number" ? "decimal" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          aria-invalid={!!inputError || flags.some((f) => f.severity === "error")}
          className={`w-full rounded-md border bg-card px-2.5 py-2 text-sm outline-none focus:border-brand ${type === "money" ? "tabular pl-6 text-right" : ""} ${ring(flags, inputError)}`}
        />
      </div>
      <FieldMessages flags={flags} inputError={inputError} />
    </div>
  );
}

// ---------- screen ----------

type SaveState = "idle" | "saving" | "saved" | "error";

export function ReviewScreen({ initial }: { initial: ReceiptView }) {
  const router = useRouter();
  const [receipt, setReceipt] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial.data));
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [force, setForce] = useState(false);
  const lastSaved = useRef(JSON.stringify(initial.data));

  const { data, inputErrors } = useMemo(() => fromDraft(draft), [draft]);
  const flagsFor = useCallback((path: string) => receipt.flags.filter((f) => f.path === path), [receipt.flags]);
  const docFlags = flagsFor("");
  const errorCount = receipt.flags.filter((f) => f.severity === "error").length + Object.keys(inputErrors).length;
  const warnCount = receipt.flags.filter((f) => f.severity === "warn").length;

  const save = useCallback(
    async (confirm = false) => {
      if (Object.keys(inputErrors).length) {
        setMessage({ kind: "error", text: "Fix the highlighted fields first." });
        return;
      }
      const serialized = JSON.stringify(data);
      if (!confirm && serialized === lastSaved.current) return;
      setSaveState("saving");
      setMessage(null);
      try {
        const res = await api<{ receipt: ReceiptView }>(`/api/receipts/${receipt.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data, confirm, force: confirm && force }),
        });
        lastSaved.current = serialized;
        setReceipt(res.receipt);
        setSaveState("saved");
        if (confirm) setMessage({ kind: "ok", text: "Saved. It's included in your spreadsheet download." });
      } catch (e) {
        setSaveState("error");
        if (e instanceof ApiError && e.code === "has_errors") {
          const body = e.body as { receipt?: ReceiptView };
          if (body?.receipt) setReceipt(body.receipt);
          lastSaved.current = serialized;
        }
        setMessage({ kind: "error", text: e instanceof ApiError ? e.message : "Couldn't save. Check your connection." });
      }
    },
    [data, inputErrors, receipt.id, force],
  );

  const set = (key: keyof Omit<Draft, "line_items">) => (v: string) => setDraft((d) => ({ ...d, [key]: v }));
  const setItem = (i: number, key: keyof ItemDraft) => (v: string) =>
    setDraft((d) => ({ ...d, line_items: d.line_items.map((li, j) => (j === i ? { ...li, [key]: v } : li)) }));
  const blur = () => void save(false);

  const field = (label: string, key: keyof Omit<Draft, "line_items">, type: FieldProps["type"] = "text", className = "") => (
    <Field
      label={label}
      path={key}
      value={draft[key]}
      onChange={set(key)}
      onBlur={blur}
      flags={flagsFor(key)}
      inputError={inputErrors[key]}
      type={type}
      className={className}
    />
  );

  const itemsTotal = sum(data.line_items.map((li) => li.amount));

  async function deleteImage() {
    if (!confirm("Delete the photo now? The extracted data stays.")) return;
    const res = await api<{ receipt: ReceiptView }>(`/api/receipts/${receipt.id}?what=image`, { method: "DELETE" });
    if (res.receipt) setReceipt(res.receipt);
  }
  async function deleteReceipt() {
    if (!confirm("Delete this receipt and its photo? This can't be undone.")) return;
    await api(`/api/receipts/${receipt.id}`, { method: "DELETE" });
    router.push("/");
    router.refresh();
  }

  const confirmed = receipt.status === "confirmed";

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-ink-soft hover:text-ink">
            ← All receipts
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Check the details</h1>
        </div>
        <p className="text-sm" data-testid="flag-summary">
          {errorCount ? (
            <span className="font-medium text-error">{errorCount} to fix</span>
          ) : (
            <span className="font-medium text-brand">Numbers add up</span>
          )}
          {warnCount > 0 && <span className="text-warn"> · {warnCount} to double-check</span>}
          <span className="ml-2 text-ink-soft">{saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}</span>
        </p>
      </div>

      {docFlags.map((f) => (
        <p key={f.code} role="alert" className="mb-4 rounded-lg bg-error-tint px-3 py-2 text-sm text-error">
          {f.message}
        </p>
      ))}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="lg:sticky lg:top-4 lg:self-start">
          <ImageViewer
            src={receipt.hasImage ? `/api/receipts/${receipt.id}/image` : null}
            expiresAt={receipt.imageExpiresAt}
            onDeleteImage={deleteImage}
          />
        </div>

        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void save(true);
          }}
        >
          <section className="rounded-card border border-line bg-card p-4">
            <h2 className="mb-3 font-semibold">Vendor and invoice</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("Vendor", "vendor_name", "text", "sm:col-span-2")}
              {field("Vendor GSTIN", "vendor_gstin")}
              {field("Invoice no.", "invoice_number")}
              {field("Date", "invoice_date", "date")}
              <div>
                <label htmlFor="f-payment_mode" className="mb-1 block text-xs font-medium text-ink-soft">
                  Paid by
                </label>
                <select
                  id="f-payment_mode"
                  value={draft.payment_mode}
                  onChange={(e) => set("payment_mode")(e.target.value)}
                  onBlur={blur}
                  className="w-full rounded-md border border-line bg-card px-2.5 py-2 text-sm"
                >
                  <option value="">Not shown</option>
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m === "upi" ? "UPI" : m[0].toUpperCase() + m.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="f-document_type" className="mb-1 block text-xs font-medium text-ink-soft">
                  Type
                </label>
                <select
                  id="f-document_type"
                  value={draft.document_type}
                  onChange={(e) => set("document_type")(e.target.value)}
                  onBlur={blur}
                  className="w-full rounded-md border border-line bg-card px-2.5 py-2 text-sm"
                >
                  {DOCUMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </div>
              {field("Buyer GSTIN", "buyer_gstin")}
              {field("Place of supply", "place_of_supply")}
            </div>
          </section>

          <section className="rounded-card border border-line bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Items</h2>
              <span className="tabular text-sm text-ink-soft">Adds up to {formatINR(itemsTotal.toFixed(2))}</span>
            </div>
            <div className="flex flex-col gap-3">
              {draft.line_items.map((li, i) => (
                <div key={i} className="grid grid-cols-6 gap-2 border-b border-line pb-3 last:border-0 sm:grid-cols-12">
                  {(
                    [
                      ["Description", "description", "text", "col-span-6 sm:col-span-3"],
                      ["Qty", "quantity", "number", "col-span-2 sm:col-span-1"],
                      ["Price", "unit_price", "money", "col-span-2 sm:col-span-3"],
                      ["GST %", "gst_rate", "number", "col-span-2 sm:col-span-1"],
                      ["Amount", "amount", "money", "col-span-5 sm:col-span-3"],
                    ] as const
                  ).map(([label, key, type, cls]) => (
                    <Field
                      key={key}
                      label={label}
                      path={`line_items.${i}.${key}`}
                      value={li[key]}
                      onChange={setItem(i, key)}
                      onBlur={blur}
                      flags={flagsFor(`line_items.${i}.${key}`)}
                      inputError={inputErrors[`line_items.${i}.${key}`]}
                      type={type}
                      className={cls}
                    />
                  ))}
                  <div className="col-span-1 flex items-end justify-end">
                    <button
                      type="button"
                      aria-label={`Remove item ${i + 1}`}
                      onClick={() => setDraft((d) => ({ ...d, line_items: d.line_items.filter((_, j) => j !== i) }))}
                      className="mb-1 rounded-md px-2 py-1.5 text-ink-soft hover:bg-error-tint hover:text-error"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  line_items: [...d.line_items, { description: "", hsn_sac: "", quantity: "1", unit_price: "", amount: "", gst_rate: "" }],
                }))
              }
              className="mt-3 text-sm font-medium text-brand hover:underline"
            >
              + Add item
            </button>
          </section>

          <section className="rounded-card border border-line bg-card p-4">
            <h2 className="mb-3 font-semibold">Tax and total</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {field("Taxable value", "subtotal", "money", "col-span-2")}
              {field("Discount", "discount", "money", "col-span-2")}
              {field("CGST", "cgst", "money")}
              {field("SGST / UTGST", "sgst", "money")}
              {field("IGST", "igst", "money")}
              {field("Cess", "cess", "money")}
              {field("Round off", "round_off", "money", "col-span-2")}
              {field("Total", "total", "money", "col-span-2")}
            </div>
          </section>

          {message && (
            <p role={message.kind === "error" ? "alert" : "status"} className={`rounded-lg px-3 py-2 text-sm ${message.kind === "error" ? "bg-error-tint text-error" : "bg-brand-tint text-brand-dark"}`}>
              {message.text}
            </p>
          )}

          <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={saveState === "saving"} className="rounded-lg bg-brand px-5 py-2.5 font-medium text-white hover:bg-brand-dark disabled:opacity-60">
                {confirmed ? "Save changes" : "Confirm and save"}
              </button>
              {errorCount > 0 && (
                <label className="flex items-center gap-1.5 text-sm text-ink-soft">
                  <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
                  Save anyway
                </label>
              )}
            </div>
            <div className="flex items-center gap-3 text-sm">
              <a href={`/api/export?format=xlsx&ids=${receipt.id}`} download className="font-medium text-brand hover:underline">
                Excel
              </a>
              <a href={`/api/export?format=csv&ids=${receipt.id}`} download className="font-medium text-brand hover:underline">
                CSV
              </a>
              <button type="button" onClick={deleteReceipt} className="text-error hover:underline">
                Delete
              </button>
            </div>
          </div>
          {confirmed && (
            <p className="text-sm">
              <Link href="/" className="font-medium text-brand hover:underline">
                + Add another receipt
              </Link>
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
