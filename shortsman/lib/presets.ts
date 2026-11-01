// Shared by client and server.
export const PRESETS = [
  { id: "tiny", label: "Tiny", words: 5 },
  { id: "short", label: "Short", words: 15 },
  { id: "brief", label: "Brief", words: 30 },
] as const;

export type PresetId = (typeof PRESETS)[number]["id"];

export const DEFAULT_PRESET: PresetId = "short";
