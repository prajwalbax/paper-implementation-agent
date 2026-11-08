import { SAMPLES } from "@/eval/samples";
import type { PresetId } from "./presets";

export type Example = {
  id: string;
  audience: string;
  preset: PresetId;
  before: string;
  /** A real output from the prompt eval (v4, gpt-oss-120b, 2026-11-01), not hand-written. */
  after: string;
};

const sampleText = (id: string) => {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown sample ${id}`);
  return s.text;
};

export const EXAMPLES: Example[] = [
  {
    id: "git-undo-commit",
    audience: "For devs",
    preset: "l",
    before: sampleText("git-undo-commit"),
    after:
      "Use git reset --soft HEAD~1 to undo the last commit while keeping changes staged. Do not reset commits already pushed to a shared branch; instead use git revert to avoid rewriting history.",
  },
  {
    id: "photosynthesis",
    audience: "For students",
    preset: "m",
    before: sampleText("photosynthesis"),
    after:
      "Photosynthesis converts CO2 and water using sunlight in chloroplasts with chlorophyll into glucose and oxygen.",
  },
  {
    id: "follow-up-email",
    audience: "For work",
    preset: "m",
    before: sampleText("follow-up-email"),
    after:
      "Wait 3-5 business days before following up on an important email; keep follow-up short, friendly, and non-accusatory.",
  },
];
