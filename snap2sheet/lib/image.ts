import "server-only";
import sharp, { type Metadata } from "sharp";

export const ACCEPTED_FORMATS = ["jpeg", "png", "webp"] as const;
/** Claude's vision sweet spot: larger images are downscaled server-side anyway and just cost more tokens. */
export const MAX_EDGE = 1568;

export class ImageError extends Error {}

/**
 * Validates by decoding (not by trusting the filename or Content-Type), applies EXIF rotation,
 * downsizes, strips metadata (GPS etc.), and re-encodes as JPEG.
 */
export async function prepareImage(input: Buffer): Promise<Buffer> {
  let meta: Metadata;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new ImageError("That file isn't an image we can read.");
  }
  if (meta.format === "heif") {
    throw new ImageError("HEIC photos aren't supported yet. Please choose 'Most Compatible' in camera settings, or upload a JPG.");
  }
  if (!meta.format || !(ACCEPTED_FORMATS as readonly string[]).includes(meta.format)) {
    throw new ImageError("Please upload a JPG, PNG or WebP image.");
  }
  if ((meta.width ?? 0) < 200 || (meta.height ?? 0) < 200) {
    throw new ImageError("That image is too small to read. Try a closer photo.");
  }
  return sharp(input, { limitInputPixels: 80_000_000 })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
}
