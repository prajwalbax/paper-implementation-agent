import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { ImageError, prepareImage } from "@/lib/image";
import { remainingExtractionFlags } from "@/lib/receipts";
import type { Flag } from "@/lib/schema";
import { decodeVisitor, encodeVisitor } from "@/lib/visitor";
import { goodReceipt } from "./fixtures";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

describe("visitor cookie", () => {
  const id = "7f9c1d2e-3b4a-4c5d-8e6f-0a1b2c3d4e5f";
  it("round-trips and rejects tampering", () => {
    const v = encodeVisitor(id, "secret-secret-secret");
    expect(decodeVisitor(v, "secret-secret-secret")).toBe(id);
    expect(decodeVisitor(v, "other-secret-secret")).toBeNull();
    expect(decodeVisitor(v.replace("7f9c", "8f9c"), "secret-secret-secret")).toBeNull();
    expect(decodeVisitor("garbage", "secret-secret-secret")).toBeNull();
    expect(decodeVisitor(undefined, "secret-secret-secret")).toBeNull();
  });
});

describe("remainingExtractionFlags", () => {
  const f = (path: string): Flag => ({ path, code: "low_confidence", severity: "warn", message: "" });
  it("drops flags for fields the user edited", () => {
    const before = goodReceipt();
    const after = goodReceipt({ total: "1771.00" });
    expect(remainingExtractionFlags([f("total"), f("vendor_name")], before, after).map((x) => x.path)).toEqual(["vendor_name"]);
  });
  it("drops line-item flags when items are added or removed", () => {
    const before = goodReceipt();
    const after = goodReceipt({ line_items: before.line_items.slice(1) });
    expect(remainingExtractionFlags([f("line_items.0.amount")], before, after)).toEqual([]);
  });
});

describe("prepareImage", () => {
  const make = (w: number, h: number, fmt: "png" | "jpeg" = "png") =>
    sharp({ create: { width: w, height: h, channels: 3, background: "#fff" } })[fmt]().toBuffer();

  it("downsizes and re-encodes as JPEG", async () => {
    const out = await prepareImage(await make(3000, 4000));
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(Math.max(meta.width!, meta.height!)).toBe(1568);
  });
  it("rejects non-images and tiny images", async () => {
    await expect(prepareImage(Buffer.from("not an image"))).rejects.toBeInstanceOf(ImageError);
    await expect(prepareImage(await make(50, 50))).rejects.toBeInstanceOf(ImageError);
  });
});
