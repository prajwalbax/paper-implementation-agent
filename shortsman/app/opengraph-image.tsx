import { ImageResponse } from "next/og";

export const alt = "Shortsman: Long answers? Put them in Shorts.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Satori can't read CSS variables, so colors are spelled out here (see globals.css tokens).
const INK = "#1f1b16";
const PAPER = "#fffbf0";
const SUNNY = "#ffd23f";
const DENIM = "#3b6fd8";

export default async function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: SUNNY, padding: 48 }}>
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: PAPER,
            border: `6px solid ${INK}`,
            borderRadius: 40,
            boxShadow: `12px 12px 0 ${INK}`,
            padding: "0 72px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 700 }}>
            <div style={{ fontSize: 34, color: DENIM, marginBottom: 12 }}>less blah. more aha.</div>
            <div style={{ fontSize: 80, fontWeight: 800, color: INK, lineHeight: 1.05, letterSpacing: -2 }}>
              Long answers? Put them in Shorts.
            </div>
            <div style={{ fontSize: 32, color: "#4a4339", marginTop: 24 }}>
              Turn overexplained AI responses into clear, concise answers.
            </div>
          </div>
          <svg width="260" height="260" viewBox="0 0 128 128" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M50 55 l-10 12" />
            <path d="M78 55 l9 -15" />
            <path d="M58 12 q6 -8 12 0" />
            <circle cx="64" cy="28" r="17" fill={PAPER} />
            <circle cx="58" cy="26" r="2.2" fill={INK} stroke="none" />
            <circle cx="70" cy="26" r="2.2" fill={INK} stroke="none" />
            <path d="M58 33 q6 5 12 0" />
            <path d="M49 51 q15 -8 30 0 l1 16 h-32 z" fill={SUNNY} />
            <path d="M47 66 h34 l5 42 h-19 l-3 -26 l-3 26 h-19 z" fill={DENIM} />
            <path d="M47 73 h34" />
            <path d="M54 108 v7" />
            <path d="M74 108 v7" />
            <path d="M47 118 h11" strokeWidth="4.5" />
            <path d="M70 118 h11" strokeWidth="4.5" />
          </svg>
        </div>
      </div>
    ),
    size,
  );
}
