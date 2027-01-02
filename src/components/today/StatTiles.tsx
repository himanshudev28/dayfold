"use client";

import React from "react";
import { BookOpen, Cake, Droplets, Footprints, Plane, Plus, Wallet } from "lucide-react";
import { useLocalFile } from "@/components/books/useLocalFile";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { CountUp } from "@/components/shared/Drawers";
import { billDue } from "@/components/views/billDue";
import { budgetOf, formatMoney } from "@/lib/money";
import { usePlanner } from "@/lib/store";
import { pageShown, shownTiles } from "@/lib/today/cards";
import "./todayCards.css";
import type { ToneKey } from "@/lib/types";

/** Fill, border and entrance delay of one of the five tiles under the hero. */
const kpiStyle = (tone: ToneKey, index: number): React.CSSProperties => ({
  background: `linear-gradient(150deg, var(--dl-soft-${tone}) 0%, var(--dl-soft-${tone}) 55%, var(--dl-surface) 130%)`,
  borderColor: `color-mix(in srgb, var(--dl-tone-${tone}) 18%, transparent)`,
  animationDelay: `${180 + index * 50}ms`,
});

const KPI_TILE =
  "dl-card dl-kpi group relative flex min-h-[150px] cursor-pointer flex-col overflow-hidden rounded-[22px] p-4 text-left hover:-translate-y-0.5";

function KpiCircles({ tone }: { tone: ToneKey }) {
  return (
    <>
      <span
        aria-hidden="true"
        className="dl-kpi-circle pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full opacity-25 transition-transform duration-500 group-hover:scale-125"
        style={{ background: `var(--dl-tone-${tone})` }}
      />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-12 -left-6 h-24 w-24 rounded-full bg-[var(--dl-veil)]" />
    </>
  );
}

function KpiHead({ tone, label, icon }: { tone: ToneKey; label: string; icon: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[10px] text-[var(--dl-on-tone)] shadow-sm"
        style={{ background: `var(--dl-tone-${tone})` }}
      >
        {icon}
      </span>
      <span className="truncate text-[13px] font-semibold" style={{ color: `var(--dl-tone-${tone})` }}>
        {label}
      </span>
    </span>
  );
}

function KpiBar({ tone, pct }: { tone: ToneKey; pct: number }) {
  return (
    <div className="relative mt-auto h-1.5 w-full overflow-hidden rounded-full bg-[var(--dl-tile-track)]">
      <div
        className="dl-kpi-fill h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: `var(--dl-tone-${tone})` }}
      />
    </div>
  );
}

const KPI_VALUE = "relative mt-3 flex h-[30px] items-baseline gap-1.5 text-[var(--dl-ink)]";
const KPI_NUMBER = "dl-font-display text-[30px] leading-none";
const KPI_UNIT = "truncate text-[12px] leading-none text-[var(--dl-ink-2)]";
const KPI_LINE = "relative mt-1 mb-2 truncate text-[12px] leading-[18px] text-[var(--dl-ink-2)]";

/* Columns for each number of tiles; an odd last one takes the row's spare room */
const KPI_GRID = [
  "",
  "grid-cols-1",
  "grid-cols-2",
  "grid-cols-2 sm:grid-cols-3 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1",
  "grid-cols-2 lg:grid-cols-4",
  "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1",
];

/** The tiles under the hero: the ones the person has chosen. */
export function StatTiles() {
  const { state, addWater, setActiveView, updateBookPage, todayKey, demo, setEditing } = usePlanner();

  const totalSpentToday = state.expenses.reduce((s, e) => s + e.amount, 0);
  // Without a budget of their own there is nothing to take the spending from
  const budget = budgetOf(state, demo);
  const leftToday = budget ? Math.max(0, budget.day - totalSpentToday) : 0;
  const currentBook = state.books.find((b) => b.status === "reading") ?? state.books[0];
  const localCover = useLocalFile(currentBook?.fileHash)?.cover;
  const bookPct = currentBook?.pages ? Math.round((currentBook.currentPage / currentBook.pages) * 100) : 0;
  // The stock cover stands in only in the demo, for one of its books that has no picture
  const bookCover =
    localCover || currentBook?.cover || (demo && currentBook && !currentBook.fileHash ? "/covers/monsoon-clockmaker.webp" : undefined);

  const nextBill = state.bills
    .filter((b) => !b.paid)
    .map((b) => ({ name: b.name, days: billDue(b, todayKey).days }))
    .sort((a, b) => a.days - b.days)[0];
  const nextTrip = state.trips
    .filter((t) => t.daysAway >= 0)
    .sort((a, b) => a.daysAway - b.daysAway)[0];
  // A hidden Family page takes its birthdays off Today too
  const familyShown = pageShown(state, "family");
  const nextBirthday = familyShown ? [...state.birthdays].sort((a, b) => a.daysLeft - b.daysLeft)[0] : undefined;

  const stepsGoal = state.stepsGoal.toLocaleString("en-US");
  const shown = shownTiles(state);
  if (!shown.length) return null;
  return (
    <section className={`dl-kpi-row dl-no-reveal grid gap-3 sm:gap-5 ${KPI_GRID[shown.length]}`}>
      {/* Water */}
      {shown.includes("water") && (
      <div onClick={() => setActiveView("health")} className={KPI_TILE} style={kpiStyle("sky", 0)}>
        <KpiCircles tone="sky" />
        {/* Covers the tile for the keyboard; its click reaches the tile */}
        <button type="button" aria-label="Water, open Health" className="absolute inset-0 cursor-pointer rounded-[22px] -outline-offset-2" />
        <div className="relative flex items-center justify-between gap-2">
          <KpiHead tone="sky" label="Water" icon={<Droplets className="h-4 w-4" />} />
          <button
            type="button"
            aria-label="Add glass of water"
            onClick={(e) => {
              e.stopPropagation();
              addWater(1);
              triggerBurst(e, "Hydrated! 💧", 740);
            }}
            className="relative flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--dl-surface)] text-[var(--dl-tone-sky)] shadow-sm transition-transform hover:scale-110 active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
        </div>
        <div className={KPI_VALUE}>
          <span className={KPI_NUMBER}><CountUp value={state.waterGlasses} /></span>
          <span className={KPI_UNIT}>/ {state.waterGoal} glasses</span>
        </div>
        <div className={KPI_LINE}>
          {state.waterGlasses >= state.waterGoal ? "Goal reached" : `${state.waterGoal - state.waterGlasses} more to go`}
        </div>
        <KpiBar tone="sky" pct={(state.waterGlasses / state.waterGoal) * 100} />
      </div>
      )}

      {/* Steps */}
      {shown.includes("steps") && (
      <button type="button" onClick={() => setActiveView("health")} className={KPI_TILE} style={kpiStyle("green", 1)}>
        <KpiCircles tone="green" />
        <span className="relative flex h-8 items-center">
          <KpiHead tone="green" label="Steps" icon={<Footprints className="h-4 w-4" />} />
        </span>
        <div className={KPI_VALUE}>
          <span className={KPI_NUMBER}><CountUp value={state.steps} /></span>
          <span className={KPI_UNIT}>/ {state.stepsGoal % 1000 === 0 ? `${state.stepsGoal / 1000}k` : stepsGoal}</span>
        </div>
        <div className={`${KPI_LINE} @container w-full`}>
          {!demo && state.steps === 0 ? (
            "No steps logged yet"
          ) : state.steps >= state.stepsGoal ? (
            "Goal reached"
          ) : (
            <>
              {(state.stepsGoal - state.steps).toLocaleString("en-US")} to{" "}
              {/* A narrow tile has room for the short form only */}
              <span className="@min-[8.5rem]:hidden">go</span>
              <span className="hidden @min-[8.5rem]:inline">your {stepsGoal} goal</span>
            </>
          )}
        </div>
        <KpiBar tone="green" pct={(state.steps / state.stepsGoal) * 100} />
      </button>
      )}

      {/* Reading */}
      {shown.includes("reading") && (
      <div onClick={() => setActiveView("library")} className={KPI_TILE} style={kpiStyle("violet", 2)}>
        <KpiCircles tone="violet" />
        <button type="button" aria-label="Reading, open Library" className="absolute inset-0 cursor-pointer rounded-[22px] -outline-offset-2" />
        <div className="relative flex items-center justify-between gap-1">
          <KpiHead
            tone="violet"
            label="Reading"
            icon={bookCover ? <img src={bookCover} alt="" className="h-full w-full object-cover" /> : <BookOpen className="h-4 w-4" />}
          />
          {currentBook && (
            <button
              type="button"
              disabled={currentBook.status !== "reading"}
              onClick={(e) => {
                e.stopPropagation();
                updateBookPage(currentBook.id, currentBook.currentPage + 10);
                triggerBurst(e, "+10 pages!", 700);
              }}
              className="relative shrink-0 cursor-pointer rounded-full bg-[var(--dl-surface)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--dl-tone-violet)] shadow-xs transition-transform hover:scale-105 active:scale-95 disabled:cursor-default disabled:opacity-40 disabled:hover:scale-100"
            >
              +10
            </button>
          )}
        </div>
        <div className={KPI_VALUE}>
          {currentBook ? (
            <>
              <span className={KPI_NUMBER}><CountUp value={bookPct} />%</span>
              <span className={KPI_UNIT}>
                p. {currentBook.currentPage}/{currentBook.pages}
              </span>
            </>
          ) : (
            <>
              <span className={KPI_NUMBER}>–</span>
              <span className={KPI_UNIT}>add a book</span>
            </>
          )}
        </div>
        <div className={KPI_LINE}>{currentBook?.title ?? "No book yet"}</div>
        <KpiBar tone="violet" pct={bookPct} />
      </div>
      )}

      {/* Left today: with no budget set, it asks for one */}
      {shown.includes("money") && (
      <button
        type="button"
        onClick={() => (budget ? setActiveView("money") : setEditing({ kind: "budget" }))}
        className={KPI_TILE}
        style={kpiStyle("sun", 3)}
      >
        <KpiCircles tone="sun" />
        <span className="relative flex h-8 items-center">
          <KpiHead tone="sun" label="Left today" icon={<Wallet className="h-4 w-4" />} />
        </span>
        <div className={`${KPI_VALUE} w-full`}>
          {budget ? (
            <>
              <span className={KPI_NUMBER}><CountUp value={leftToday} format={(n) => formatMoney(n, { round: true })} /></span>
              <span className={KPI_UNIT}>of {formatMoney(budget.day)}</span>
            </>
          ) : (
            <span className="dl-font-display truncate text-[22px] leading-none">Set a budget</span>
          )}
        </div>
        <div className={`${KPI_LINE} w-full`}>
          {!budget
            ? `${formatMoney(totalSpentToday)} spent today`
            : !nextBill
            ? "No bills waiting"
            : nextBill.days < 0
            ? `${nextBill.name} is overdue`
            : nextBill.days === 0
            ? `${nextBill.name} due today`
            : `${nextBill.name} due in ${nextBill.days}d`}
        </div>
        <KpiBar tone="sun" pct={budget?.day ? (totalSpentToday / budget.day) * 100 : 0} />
      </button>
      )}

      {/* Coming up */}
      {shown.includes("coming") && (
      <button
        type="button"
        onClick={() => setActiveView("plans")}
        className={KPI_TILE}
        style={kpiStyle("coral", 4)}
      >
        <KpiCircles tone="coral" />
        <span className="relative flex h-8 items-center">
          <KpiHead tone="coral" label="Coming up" icon={<Plane className="h-4 w-4" />} />
        </span>
        <div className={`${KPI_VALUE} w-full`}>
          <span className={KPI_NUMBER}>{nextTrip ? `${nextTrip.daysAway}d` : "–"}</span>
          <span className={KPI_UNIT}>
            {nextTrip ? `to ${nextTrip.title.replace(/ trip$/i, "")}` : "no trip planned"}
          </span>
        </div>
        <div className={`${KPI_LINE} flex w-full items-center gap-1.5`}>
          {nextBirthday ? (
            <>
              <Cake aria-hidden="true" className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {nextBirthday.name} {nextBirthday.daysLeft === 0 ? "today" : `in ${nextBirthday.daysLeft}d`}
              </span>
            </>
          ) : familyShown ? (
            "No birthdays added"
          ) : null}
        </div>
        {/* fills over the four weeks before the trip */}
        <KpiBar tone="coral" pct={nextTrip ? ((28 - nextTrip.daysAway) / 28) * 100 : 0} />
      </button>
      )}
    </section>
  );
}
