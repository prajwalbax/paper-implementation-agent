import { NextResponse } from "next/server";
import { getServerConfig } from "@/lib/config";
import { jsonError } from "@/lib/http";
import { purgeExpiredImages } from "@/lib/receipts";

export const runtime = "nodejs";

/** Called hourly by a scheduler (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`). */
export async function GET(req: Request) {
  const secret = getServerConfig().CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return jsonError(401, "unauthorized", "Unauthorized.");
  }
  const purged = await purgeExpiredImages();
  return NextResponse.json({ purged });
}
