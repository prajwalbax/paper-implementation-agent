import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewScreen } from "@/components/ReviewScreen";
import { getOwnedReceipt, toView } from "@/lib/receipts";
import { getVisitorId } from "@/lib/visitor";

export const metadata: Metadata = { title: "Review receipt · Snap-to-Sheet", robots: { index: false } };

export default async function ReviewPage({ params }: PageProps<"/r/[id]">) {
  const { id } = await params;
  const row = await getOwnedReceipt(id, await getVisitorId());
  if (!row) notFound();
  return <ReviewScreen initial={toView(row)} />;
}
