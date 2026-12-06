import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Snap-to-Sheet: receipt photo to spreadsheet",
  description: "Snap a receipt or GST invoice, check the numbers, and download a clean spreadsheet.",
};

export const viewport: Viewport = { themeColor: "#0f7b5f" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <header className="border-b border-line bg-card">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span aria-hidden className="grid h-7 w-7 place-items-center rounded-md bg-brand text-sm text-white">
                S
              </span>
              Snap-to-Sheet
            </Link>
            <span className="text-xs text-ink-soft">Photos auto-delete after 24h</span>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-line px-4 py-6 text-center text-xs text-ink-soft">
          Built for Indian receipts and GST invoices. Always check the numbers before filing.
        </footer>
      </body>
    </html>
  );
}
