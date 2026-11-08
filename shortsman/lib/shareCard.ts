// Draws a shareable 1080×1080 PNG of a result, entirely in the browser (nothing is uploaded).

const SIZE = 1080;
const PAD = 90;
const COLORS = {
  ink: "#1f1b16",
  inkSoft: "#4a4339",
  paper: "#fffbf0",
  sunny: "#ffd23f",
  denim: "#3b6fd8",
};

/** Greedy word wrap; `measure` returns the rendered width of a string. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= maxWidth || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Picks the largest font size (from `sizes`, largest first) whose wrapped text fits the box. */
export function fitText(
  text: string,
  box: { width: number; height: number },
  sizes: number[],
  measureAt: (s: string, size: number) => number,
  lineHeight = 1.35,
): { size: number; lines: string[] } {
  const maxLinesAt = (size: number) => Math.max(1, Math.floor(box.height / (size * lineHeight)));
  for (const size of sizes) {
    const lines = wrapText(text, box.width, (s) => measureAt(s, size));
    if (lines.length <= maxLinesAt(size)) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  const max = maxLinesAt(size);
  const lines = wrapText(text, box.width, (s) => measureAt(s, size));
  return { size, lines: [...lines.slice(0, max - 1), `${lines[max - 1]}…`] };
}

function fontFamily(variable: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return value ? `${value}, ${fallback}` : fallback;
}

export async function drawShareCard(output: string, inWords: number, outWords: number): Promise<Blob> {
  await document.fonts.ready;
  const display = fontFamily("--font-bricolage", "system-ui, sans-serif");
  const body = fontFamily("--font-inter", "system-ui, sans-serif");
  const hand = fontFamily("--font-caveat", "cursive");

  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");

  // Background + tactile card.
  ctx.fillStyle = COLORS.sunny;
  ctx.fillRect(0, 0, SIZE, SIZE);
  const card = { x: 60, y: 60, w: SIZE - 132, h: SIZE - 132 };
  ctx.fillStyle = COLORS.ink;
  roundRect(ctx, card.x + 12, card.y + 12, card.w, card.h, 40);
  ctx.fill();
  ctx.fillStyle = COLORS.paper;
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 6;
  roundRect(ctx, card.x, card.y, card.w, card.h, 40);
  ctx.fill();
  ctx.stroke();

  // Header.
  ctx.fillStyle = COLORS.denim;
  ctx.font = `48px ${hand}`;
  ctx.fillText("less blah. more aha.", PAD + 30, PAD + 90);

  ctx.fillStyle = COLORS.ink;
  ctx.font = `800 64px ${display}`;
  ctx.fillText(`${inWords} → ${outWords} words`, PAD + 30, PAD + 180);

  // Squiggle underline.
  ctx.strokeStyle = COLORS.sunny;
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(PAD + 30, PAD + 210);
  ctx.bezierCurveTo(PAD + 200, PAD + 190, PAD + 380, PAD + 230, PAD + 560, PAD + 205);
  ctx.stroke();

  // The answer, sized to fit between the header and the footer.
  const footerY = card.y + card.h - 70;
  const textTop = PAD + 270;
  const box = { width: card.w - 2 * (PAD - 30) - 60, height: footerY - 80 - textTop };
  const { size, lines } = fitText(output, box, [56, 50, 44, 38, 34, 30], (s, sz) => {
    ctx.font = `600 ${sz}px ${body}`;
    return ctx.measureText(s).width;
  });
  ctx.fillStyle = COLORS.ink;
  ctx.font = `600 ${size}px ${body}`;
  ctx.textBaseline = "top";
  lines.forEach((line, i) => ctx.fillText(line, PAD + 30, textTop + i * size * 1.35));
  ctx.textBaseline = "alphabetic";

  // Footer.
  ctx.fillStyle = COLORS.inkSoft;
  ctx.font = `600 40px ${body}`;
  const lead = "Shortened with ";
  ctx.fillText(lead, PAD + 30, footerY);
  const leadWidth = ctx.measureText(lead).width;
  ctx.fillStyle = COLORS.ink;
  ctx.font = `800 40px ${display}`;
  ctx.fillText("shortsman.xyz", PAD + 30 + leadWidth, footerY);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create image"))), "image/png"),
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Uses the native share sheet when it can share files (mostly mobile), else downloads the PNG. */
export async function shareOrDownload(blob: Blob): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], "shortsman.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Shortsman", text: "Less blah. More aha. shortsman.xyz" });
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "shortsman.png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}
