import { SAMPLES } from "@/eval/samples";
import type { PresetId } from "./presets";

export type Example = {
  id: string;
  audience: string;
  preset: PresetId;
  before: string;
  /** A real output from the prompt eval (v6, gpt-oss-120b, 2026-11-08), not hand-written. */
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
      "To undo the last commit but keep changes staged, run git reset --soft HEAD~1; it moves the branch back one commit without altering the working directory or index. Do not use reset on commits already pushed to a shared branch—rewriting history can break teammates. Instead use git revert, which adds a new commit that undoes the changes.",
  },
  {
    id: "photosynthesis",
    audience: "For students",
    preset: "m",
    before: sampleText("photosynthesis"),
    after:
      "Photosynthesis lets plants, algae and some bacteria use chlorophyll in chloroplasts to turn sunlight, carbon dioxide and water into glucose and release oxygen. This converts solar energy into chemical energy for growth and supplies the oxygen we breathe.",
  },
  {
    id: "follow-up-email",
    audience: "For work",
    preset: "m",
    before: sampleText("follow-up-email"),
    after:
      "Wait 3-5 business days after no reply, then send a short, friendly reminder that restates your request and makes replying easy; avoid sounding impatient or accusatory.",
  },
];
