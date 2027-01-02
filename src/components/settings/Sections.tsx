"use client";

/* Which pages and which parts of Today show, and how a day and a week are laid out. */

import React from "react";
import { CalendarDays, LayoutGrid, PanelsTopLeft } from "lucide-react";
import { CARD, CardHead } from "@/components/shared/Drawers";
import { NAV_ITEMS, SETTINGS_ITEM } from "@/components/shell/AppRail";
import { pageShown } from "@/lib/look";
import { prefsOf, setPref } from "@/lib/planner-docs";
import { ALWAYS_SHOWN, TODAY_CARDS, TODAY_TILES, type WeekStart } from "@/lib/prefs";
import { usePlanner } from "@/lib/store";
import { hourChoices, hourLabel, MIN_SPAN, setHours, showCard, showPage, showTile } from "./changes";
import { Choice, FOCUS, HEADING, NOTE, SwitchRow } from "./controls";

const GRID = "grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3";

export function Pages() {
  const { state, change } = usePlanner();
  return (
    <section aria-label="Pages" className={CARD}>
      <CardHead icon={PanelsTopLeft} tone="green" title="Pages" sub="A hidden page keeps its data." className="mb-3" />
      <ul className={GRID}>
        {[...NAV_ITEMS, SETTINGS_ITEM].map(({ id, label }) => {
          const fixed = ALWAYS_SHOWN.includes(id);
          return (
            <SwitchRow
              key={id}
              name={label}
              note={fixed ? "Always shown" : undefined}
              label={`Show the ${label} page`}
              on={fixed || pageShown(state, id)}
              disabled={fixed}
              onChange={(on) => change((s) => showPage(s, id, on))}
            />
          );
        })}
      </ul>
    </section>
  );
}

export function TodayParts() {
  const { state, change } = usePlanner();
  const { hiddenCards, tiles } = prefsOf(state);
  return (
    <section aria-label="Today's page" className={CARD}>
      <CardHead icon={LayoutGrid} tone="sun" title="Today's page" sub="Choose what it shows." className="mb-3" />
      <h3 className={`mb-2 ${HEADING}`}>Cards</h3>
      <ul className={GRID}>
        {TODAY_CARDS.map(({ id, label }) => (
          <SwitchRow
            key={id}
            name={label}
            label={`Show ${label} on Today`}
            on={!hiddenCards.includes(id)}
            onChange={(on) => change((s) => showCard(s, id, on))}
          />
        ))}
      </ul>
      <h3 className={`mt-4 mb-2 ${HEADING}`}>Number tiles</h3>
      <ul className={GRID}>
        {TODAY_TILES.map(({ id, label, page }) => {
          const gone = !pageShown(state, page);
          return (
            <SwitchRow
              key={id}
              name={label}
              note={gone ? `${NAV_ITEMS.find((n) => n.id === page)?.label} page is off` : undefined}
              label={`Show the ${label} tile`}
              on={!gone && (!tiles || tiles.includes(id))}
              disabled={gone}
              onChange={(on) => change((s) => showTile(s, id, on))}
            />
          );
        })}
      </ul>
    </section>
  );
}

function Hour({
  label,
  value,
  choices,
  onPick,
}: {
  label: string;
  value: number;
  choices: number[];
  onPick: (min: number) => void;
}) {
  return (
    <label className="min-w-0 flex-1">
      <span className="block text-[12px] text-[var(--dl-ink-3)]">{label}</span>
      <select
        value={value}
        onChange={(e) => onPick(Number(e.target.value))}
        className={`mt-1 h-11 w-full cursor-pointer rounded-xl border border-[var(--dl-line-2)] bg-[var(--dl-surface)] px-3 text-[14px] text-[var(--dl-ink)] tabular-nums ${FOCUS}`}
      >
        {choices.map((min) => (
          <option key={min} value={min}>
            {hourLabel(min)}
          </option>
        ))}
      </select>
    </label>
  );
}

const WEEK_STARTS: readonly (readonly [WeekStart, string])[] = [
  [1, "Monday"],
  [0, "Sunday"],
  [6, "Saturday"],
];

export function Days() {
  const { state, change } = usePlanner();
  const { dayFrom, dayTo, weekStart } = prefsOf(state);
  return (
    <section aria-label="Days and weeks" className={`${CARD} gap-4`}>
      <CardHead icon={CalendarDays} tone="sky" title="Days and weeks" sub="How your time is laid out." className="" />
      <div className="grid gap-4 md:grid-cols-2">
        <fieldset className="min-w-0">
          <legend className={`mb-1 ${HEADING}`}>Planning hours</legend>
          <div className="flex gap-2">
            <Hour
              label="From"
              value={dayFrom}
              choices={hourChoices(0, 24 * 60 - MIN_SPAN, dayFrom)}
              onPick={(min) => change((s) => setHours(s, "from", min))}
            />
            <Hour
              label="To"
              value={dayTo}
              choices={hourChoices(MIN_SPAN, 24 * 60, dayTo)}
              onPick={(min) => change((s) => setHours(s, "to", min))}
            />
          </div>
          <p className={`mt-2 ${NOTE}`}>“Plan my day” puts tasks between these times, at least 2 hours apart.</p>
        </fieldset>
        <div className="min-w-0">
          <Choice
            legend="First day of the week"
            value={weekStart}
            options={WEEK_STARTS}
            onPick={(day) => change((s) => setPref(s, "weekStart", day))}
          />
          <p className={`mt-2 ${NOTE}`}>Changes how the Calendar is drawn.</p>
        </div>
      </div>
      <p className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--dl-surface-2)] px-3.5 py-3">
        <span className={HEADING}>Currency</span>
        <span className={NOTE}>₹ Indian rupee</span>
      </p>
    </section>
  );
}
