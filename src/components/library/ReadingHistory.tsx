"use client";

/* Twelve weeks of reading, one square a day. */
import React, { useState } from "react";
import { motion } from "framer-motion";
import { CalendarDays, Flame } from "lucide-react";
import { CARD, CardHead, CountUp, StatTile } from "@/components/shared/Drawers";
import { addDays, fromKey } from "@/lib/dates";
import { HEAT_DAYS, type ReadingHistory } from "@/lib/library/charts";
import { shortDay, weekday } from "./ReadingGoal";

const HEAT = ["var(--dl-track)", "#c9ecff", "#7cc8f5", "#3d9be6", "#2f45d6"];
const heatLevel = (pages: number) => (pages === 0 ? 0 : Math.min(4, 1 + Math.floor(pages / 12)));

export function TwelveWeeks({ history, todayKey }: { history: ReadingHistory; todayKey: string }) {
  const [square, setSquare] = useState<number | null>(null);
  const dayFrom = (i: number) => fromKey(addDays(todayKey, i - (HEAT_DAYS - 1)));
  return (
    <div className={CARD} data-testid="twelve-weeks">
      <CardHead
        icon={CalendarDays}
        tone="sky"
        title="Last 12 weeks"
        sub="One square a day, darker means more pages"
        right={
          history.run > 0 && (
            <span className="dl-chip dl-chip-sky">
              <Flame className="h-3 w-3" />
              {history.run}-day run
            </span>
          )
        }
      />
      <div
        className="grid grid-flow-col grid-rows-7 gap-[4px]"
        role="img"
        aria-label={`Pages read on ${history.daysRead} of the last ${HEAT_DAYS} days`}
        onMouseLeave={() => setSquare(null)}
      >
        {history.heat.map((n, i) => (
          <motion.span
            key={i}
            title={`${shortDay(dayFrom(i))} · ${n} pages`}
            onMouseEnter={() => setSquare(i)}
            className="aspect-square rounded-[4px]"
            style={{
              background: HEAT[heatLevel(n)],
              outline: i === HEAT_DAYS - 1 ? "2px solid var(--dl-primary)" : undefined,
              outlineOffset: 1,
            }}
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: 1, scale: 1 }}
            whileHover={{ scale: 1.25 }}
            transition={{ type: "spring", stiffness: 380, damping: 22, delay: square === null ? Math.floor(i / 7) * 0.03 : 0 }}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between text-[11.5px] text-[var(--dl-ink-3)]">
        <span className="min-h-[16px] font-medium text-[var(--dl-ink-2)]">
          {square === null
            ? "Hover a day"
            : `${weekday(dayFrom(square))} ${shortDay(dayFrom(square))} · ${history.heat[square] || "no"} pages`}
        </span>
        <span className="flex items-center gap-1">
          Less
          {HEAT.map((c) => (
            <span key={c} className="h-[10px] w-[10px] rounded-[3px]" style={{ background: c }} />
          ))}
          More
        </span>
      </div>
      <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
        <StatTile tone="sky" label="Best day" value={<CountUp value={history.best} />} sub="pages" />
        <StatTile tone="blue" label="Days read" value={<CountUp value={history.daysRead} />} sub={`of ${HEAT_DAYS}`} />
        <StatTile tone="violet" label="Average" value={<CountUp value={history.average} />} sub="pages a day" />
      </div>
    </div>
  );
}
