import { NextResponse } from "next/server";
import { alertConfigErrorThrottled } from "@/lib/alerts";
import { getServerConfig } from "@/lib/config";
import { getDb, schema } from "@/lib/db";
import { estimateCostMicros, ExtractError, getExtractor, type ExtractErrorCode } from "@/lib/extract";
import { jsonError, isSameOrigin } from "@/lib/http";
import { ImageError, prepareImage } from "@/lib/image";
import { recordSpend, releaseUpload, reserveUpload } from "@/lib/limits";
import { computeFlags, listReceipts, toView } from "@/lib/receipts";
import { getImageStore, newImageKey } from "@/lib/storage";
import { normalizeExtraction } from "@/lib/validate";
import { getOrCreateVisitorId, getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";
export const maxDuration = 60;

const EXTRACT_ERRORS: Record<ExtractErrorCode, { status: number; message: string }> = {
  REFUSED: { status: 422, message: "We couldn't read this image. Try a clearer photo of just the receipt." },
  TRUNCATED: { status: 422, message: "This receipt is too long to read in one photo. Try photographing it in parts." },
  INVALID_OUTPUT: { status: 502, message: "We couldn't make sense of this receipt. Please try again." },
  RATE_LIMITED: { status: 503, message: "We're busy right now. Please try again in a minute." },
  PROVIDER: { status: 502, message: "Reading the receipt failed. Please try again." },
  CONFIG: { status: 500, message: "The service isn't configured correctly." },
};

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return jsonError(403, "forbidden", "Cross-site request blocked.");
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data")) {
    return jsonError(415, "bad_content_type", "Upload the image as multipart/form-data.");
  }
  const cfg = getServerConfig();
  const maxBytes = cfg.MAX_UPLOAD_MB * 1024 * 1024;
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes + 64 * 1024) return jsonError(413, "too_large", `Images must be under ${cfg.MAX_UPLOAD_MB} MB.`);

  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("image");
    file = f instanceof File ? f : null;
  } catch {
    return jsonError(400, "bad_form", "Couldn't read the upload.");
  }
  if (!file || file.size === 0) return jsonError(400, "no_image", "Choose a photo of a receipt.");
  if (file.size > maxBytes) return jsonError(413, "too_large", `Images must be under ${cfg.MAX_UPLOAD_MB} MB.`);

  let image: Buffer;
  try {
    image = await prepareImage(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof ImageError) return jsonError(400, "bad_image", e.message);
    throw e;
  }

  const visitorId = await getOrCreateVisitorId();
  const limit = await reserveUpload(visitorId);
  if (!limit.ok) {
    return limit.reason === "daily_uploads"
      ? jsonError(429, "daily_limit", `You've reached today's limit of ${cfg.UPLOADS_PER_DAY_ANON} receipts. Come back tomorrow.`)
      : jsonError(503, "budget", "We've hit this month's free capacity. Please try again later.");
  }

  let result;
  try {
    result = await getExtractor().extract({ data: image, mediaType: "image/jpeg" });
  } catch (e) {
    await releaseUpload(visitorId);
    if (e instanceof ExtractError) {
      // Log the code only, never receipt contents.
      console.error(`[extract] ${e.code}: ${e.message}`);
      if (e.code === "CONFIG") alertConfigErrorThrottled(e.message);
      const m = EXTRACT_ERRORS[e.code];
      return jsonError(m.status, e.code.toLowerCase(), m.message);
    }
    throw e;
  }

  const costMicros = estimateCostMicros(result);
  await recordSpend(costMicros);

  const { data, flags: extractionFlags } = normalizeExtraction(result.extraction);
  const flags = computeFlags(data, extractionFlags);
  const imageKey = newImageKey();
  await getImageStore().put(imageKey, image);

  const [row] = await getDb()
    .insert(schema.receipts)
    .values({
      visitorId,
      imageKey,
      extracted: result.extraction,
      data,
      flags,
      extractionFlags,
      promptVersion: result.promptVersion,
      model: result.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      costMicros,
    })
    .returning();

  return NextResponse.json({ receipt: toView(row) }, { status: 201 });
}

export async function GET() {
  const visitorId = await getVisitorId();
  if (!visitorId) return NextResponse.json({ receipts: [] });
  const rows = await listReceipts(visitorId);
  return NextResponse.json({ receipts: rows.map(toView) });
}
