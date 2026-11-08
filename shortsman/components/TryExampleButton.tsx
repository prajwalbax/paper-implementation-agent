"use client";

import { track } from "@/lib/analytics";
import { prefillTool } from "@/lib/prefill";
import type { PresetId } from "@/lib/presets";
import { buttonClass } from "./button";

type Props = { id: string; text: string; preset: PresetId; label: string };

export function TryExampleButton({ id, text, preset, label }: Props) {
  return (
    <button
      type="button"
      onClick={() => {
        track({ name: "example_try", data: { example: id } });
        prefillTool({ text, preset });
      }}
      className={buttonClass("secondary", "md", "text-sm")}
      aria-label={`Try this one: ${label}`}
    >
      Try this one
    </button>
  );
}
