"use client";

import React from "react";
import { CalendarCheck } from "lucide-react";
import { CARD, CardHead, StatTile } from "@/components/shared/Drawers";
import { weekStart } from "@/lib/dates";
import { ROUTINES } from "@/lib/practice/catalog";
import { practiceHistory, ROUTINE_NAME } from "@/lib/practice/routines";
import type { PlannerState } from "@/lib/types";

const TONE = { yoga: "violet", gym: "coral", home: "green" } as const;
const times = (n: number) => (n === 1 ? "1 practice" : `${n} practices`);

/** Read from the finished practice blocks on the days; nothing of its own is stored. */
export function History({ state }: { state: PlannerState }) {
  const history = practiceHistory(state);
  const week = history.weeks.find((w) => w.week === weekStart(state.currentDate));
  return (
    <section className={CARD} aria-label="Practice history">
      <CardHead
        icon={CalendarCheck}
        tone="green"
        title="This week"
        sub={week ? times(week.total) : "Nothing finished yet"}
      />
      <div className="grid grid-cols-3 gap-2">
        {ROUTINES.map((r) => (
          <StatTile key={r} tone={TONE[r]} label={r === "home" ? "Home" : ROUTINE_NAME[r]} value={week?.[r] ?? 0} />
        ))}
      </div>
      <p className="mt-4 text-[13px] text-[var(--dl-ink-2)]">
        {history.total
          ? `${times(history.total)} in all.`
          : "Finish a session and it is counted here."}
      </p>
    </section>
  );
}
