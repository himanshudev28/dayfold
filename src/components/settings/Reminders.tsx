"use client";

import React from "react";
import { BellRing } from "lucide-react";
import { CARD, CardHead } from "@/components/shared/Drawers";
import { playChime } from "@/components/shared/ConfettiBurst";
import { prefsOf, setPref } from "@/lib/planner-docs";
import { type Lead } from "@/lib/prefs";
import { formatClock, formatDuration } from "@/lib/schedule";
import { setSounds, soundsOn, useSounds } from "@/lib/sounds";
import { usePlanner } from "@/lib/store";
import { Choice, NOTE, SwitchRow } from "./controls";

const LEADS: readonly (readonly [Lead, string])[] = [
  [45, "45 minutes"],
  [60, "60 minutes"],
  [90, "90 minutes"],
];

export function Reminders() {
  const { state, change, showToast } = usePlanner();
  const { lead } = prefsOf(state);
  const sounds = useSounds();

  // The same card a real reminder uses, with a made-up block
  const tryIt = () => {
    const now = new Date();
    const start = now.getHours() * 60 + now.getMinutes() + lead;
    showToast({
      title: `Deep work in ${formatDuration(lead)}`,
      subtitle: `Starts at ${formatClock(start)} · Sample`,
      tone: "sun",
      icon: "sparkle",
    });
    if (soundsOn()) playChime();
  };

  return (
    <section aria-label="Reminders" className={`${CARD} gap-4`}>
      <CardHead icon={BellRing} tone="coral" title="Reminders" sub="When they come." className="" />
      <Choice
        legend="Remind me before a block starts"
        value={lead}
        options={LEADS}
        onPick={(minutes) => change((s) => setPref(s, "lead", minutes))}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={tryIt} className="dl-btn dl-btn-ghost min-h-11">
          <BellRing className="h-4 w-4" />
          Try it
        </button>
        <p className={NOTE}>Shows a sample reminder.</p>
      </div>
      <ul>
        <SwitchRow
          name="Sounds"
          note="A short chime when you finish something, on this device"
          label="Sounds"
          on={sounds}
          onChange={setSounds}
        />
      </ul>
    </section>
  );
}
