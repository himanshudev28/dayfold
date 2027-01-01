"use client";

import React from "react";
import { FocusTimer } from "@/components/today/FocusTimer";
import { Habits } from "@/components/today/Habits";
import { Mood } from "@/components/today/Mood";
import { NeedsAttention } from "@/components/today/NeedsAttention";
import { StatTiles } from "@/components/today/StatTiles";
import { useTodayList } from "@/components/today/TodayList";
import { Week } from "@/components/today/Week";
import { YourDay } from "@/components/today/YourDay";
import { usePlanner } from "@/lib/store";
import { HeroScene } from "./HeroScene";

export { DayTimeline } from "@/components/today/DayTimeline";
export { NeedsAttention };

export function TodayView() {
  const { todayKey } = usePlanner();
  const todayList = useTodayList();

  return (
    <div className="space-y-5 max-w-[1132px] mx-auto anim-in">
      {/* Hero Illustrated Landscape + 24h Dial */}
      <HeroScene />

      {/* 5 Pastel KPI Action Cards */}
      <StatTiles />

      {/* Your day Timeline Card */}
      <YourDay />

      {/* Today's list + Focus timer */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-5">
        {todayList}
        <FocusTimer />
      </section>

      {/* Needs attention + Habits */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] gap-5">
        <NeedsAttention key={todayKey} />
        <Habits />
      </section>

      {/* How are you today? + This week */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Mood />
        <Week />
      </section>
    </div>
  );
}
