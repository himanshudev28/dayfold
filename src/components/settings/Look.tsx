"use client";

import React from "react";
import { Check, Moon, Palette, Sun, SunMoon } from "lucide-react";
import { CARD, CardHead } from "@/components/shared/Drawers";
import { themeWipe } from "@/components/shared/themeWipe";
import { chosenLook, DARK_QUERY, setLook, themeFor } from "@/lib/look";
import { prefsOf, setPref } from "@/lib/planner-docs";
import { ACCENTS, type AccentId, type Look as LookId } from "@/lib/prefs";
import { usePlanner } from "@/lib/store";
import { Choice } from "./controls";

const LOOKS = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["auto", "Automatic"],
] as const;
const ICONS = { light: Sun, dark: Moon, auto: SunMoon };
const SWATCHES = (Object.keys(ACCENTS) as AccentId[]).map((id) => [id, ACCENTS[id].label] as const);

export function Look() {
  const { state, change } = usePlanner();
  const chosen = chosenLook(state) ?? state.theme;

  const pick = (look: LookId, event: React.MouseEvent) => {
    const dark = window.matchMedia(DARK_QUERY).matches;
    const apply = () => change((s) => setLook(s, look, dark));
    // The new theme opens from where it was picked
    if (themeFor(look, dark) === state.theme) apply();
    else themeWipe(apply, event);
  };

  return (
    <section aria-label="Look" className={`${CARD} gap-4`}>
      <CardHead icon={Palette} tone="blue" title="Look" sub="Theme and colour." className="" />
      <Choice
        legend="Theme"
        value={chosen}
        options={LOOKS}
        onPick={pick}
        draw={(look) => {
          const Icon = ICONS[look];
          return <Icon aria-hidden="true" className="h-4 w-4" />;
        }}
      />
      <Choice
        legend="Accent colour"
        value={prefsOf(state).accent}
        options={SWATCHES}
        onPick={(accent) => change((s) => setPref(s, "accent", accent))}
        draw={(id, checked) => (
          // A disc of cut paper: the colour, with its own shadow a step behind it
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white shadow-[2px_3px_0_rgba(11,16,48,0.18)]"
            style={{ background: ACCENTS[id][state.theme].fill }}
          >
            {checked && <Check className="h-4 w-4" strokeWidth={3} />}
          </span>
        )}
      />
    </section>
  );
}
