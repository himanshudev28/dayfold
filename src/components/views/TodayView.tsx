"use client";

import React, { useEffect, useRef, useState } from "react";
import { FocusTimer } from "@/components/today/FocusTimer";
import { Habits } from "@/components/today/Habits";
import { Mood } from "@/components/today/Mood";
import { NeedsAttention } from "@/components/today/NeedsAttention";
import { StatTiles } from "@/components/today/StatTiles";
import { useTodayList } from "@/components/today/TodayList";
import { Week } from "@/components/today/Week";
import { YourDay } from "@/components/today/YourDay";
import { usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { HeroScene } from "./HeroScene";

export { NeedsAttention };

/** From this hour the day is looked back on: Mood and the week move up. */
const EVENING_HOUR = 18;

/**
 * Whether the evening order is in use. Decided only after the page is on screen,
 * and never while a card that would move has focus.
 */
function useEvening(cards: React.RefObject<HTMLDivElement | null>) {
  // Each minute, so that a move held back by focus happens soon after it leaves
  const minute = useNow(60 * 1000).getTime();
  const [evening, setEvening] = useState(false);
  useEffect(() => {
    // The clock itself: until the page has taken over, `useNow` is the server's placeholder
    const next = new Date().getHours() >= EVENING_HOUR;
    if (!cards.current?.contains(document.activeElement)) setEvening(next);
  }, [minute, cards]);
  return evening;
}

export function TodayView() {
  const { todayKey } = usePlanner();
  const todayList = useTodayList();
  const cards = useRef<HTMLDivElement>(null);
  const evening = useEvening(cards);

  /* Today's list + Focus timer */
  const list = (
    <section key="list" className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-5">
      {todayList}
      <FocusTimer />
    </section>
  );
  /* Needs attention + Habits */
  const attention = (
    <section key="attention" className="grid grid-cols-1 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] gap-5">
      <NeedsAttention key={todayKey} />
      <Habits />
    </section>
  );
  /* How are you today? + This week */
  const mood = (
    <section key="mood" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <Mood />
      <Week />
    </section>
  );

  return (
    <div className="space-y-5 max-w-[1132px] mx-auto anim-in">
      {/* Hero Illustrated Landscape + 24h Dial */}
      <HeroScene />

      {/* Pastel KPI Action Cards */}
      <StatTiles />

      {/* Your day: the three bands */}
      <YourDay />

      <div ref={cards} className="space-y-5">
        {evening ? [mood, list, attention] : [list, attention, mood]}
      </div>
    </div>
  );
}
