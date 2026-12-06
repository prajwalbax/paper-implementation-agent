import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, isSameOrigin } from "@/lib/http";
import { deleteImageNow, deleteReceipt, getOwnedReceipt, toView, updateReceipt } from "@/lib/receipts";
import { ReceiptDataSchema } from "@/lib/schema";
import { hasErrors } from "@/lib/validate";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const PatchSchema = z.object({
  data: ReceiptDataSchema,
  confirm: z.boolean().default(false),
  /** Confirm even with error flags ("save anyway"). */
  force: z.boolean().default(false),
});

export async function GET(_req: Request, { params }: Ctx) {
  const row = await getOwnedReceipt((await params).id, await getVisitorId());
  if (!row) return jsonError(404, "not_found", "Receipt not found.");
  return NextResponse.json({ receipt: toView(row) });
}

export async function PATCH(req: Request, { params }: Ctx) {
  if (!isSameOrigin(req)) return jsonError(403, "forbidden", "Cross-site request blocked.");
  const row = await getOwnedReceipt((await params).id, await getVisitorId());
  if (!row) return jsonError(404, "not_found", "Receipt not found.");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "bad_json", "Invalid JSON.");
  }
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: { code: "invalid", message: "Some fields aren't valid." },
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 },
    );
  }
  const { data, confirm, force } = parsed.data;
  const updated = await updateReceipt(row, data, false);
  if (confirm) {
    if (hasErrors(updated.flags) && !force) {
      return NextResponse.json(
        { error: { code: "has_errors", message: "Fix the highlighted fields, or choose save anyway." }, receipt: toView(updated) },
        { status: 409 },
      );
    }
    const confirmed = await updateReceipt(updated, data, true);
    return NextResponse.json({ receipt: toView(confirmed) });
  }
  return NextResponse.json({ receipt: toView(updated) });
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!isSameOrigin(req)) return jsonError(403, "forbidden", "Cross-site request blocked.");
  const row = await getOwnedReceipt((await params).id, await getVisitorId());
  if (!row) return jsonError(404, "not_found", "Receipt not found.");
  if (new URL(req.url).searchParams.get("what") === "image") {
    await deleteImageNow(row);
    const fresh = await getOwnedReceipt(row.id, row.visitorId);
    return NextResponse.json({ receipt: fresh ? toView(fresh) : null });
  }
  await deleteReceipt(row);
  return new NextResponse(null, { status: 204 });
}
