import { jsonError } from "@/lib/http";
import { getOwnedReceipt } from "@/lib/receipts";
import { getImageStore } from "@/lib/storage";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const row = await getOwnedReceipt((await params).id, await getVisitorId());
  if (!row || !row.imageKey || row.imageDeletedAt) return jsonError(404, "not_found", "Image not available.");
  const data = await getImageStore().get(row.imageKey);
  if (!data) return jsonError(404, "not_found", "Image not available.");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
    },
  });
}
