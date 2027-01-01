"use client";

/* A preview of the scenery banner while it is built. Deleted before release. */

import { notFound } from "next/navigation";
import React, { useEffect, useState } from "react";
import { SceneBanner } from "@/components/scene/SceneBanner";
import { CalendarMotif } from "@/components/scene/motifs/calendar";
import { FamilyMotif } from "@/components/scene/motifs/family";
import { HealthMotif } from "@/components/scene/motifs/health";
import { MoneyMotif } from "@/components/scene/motifs/money";
import { PlansMotif } from "@/components/scene/motifs/plans";
import { JournalMotif } from "@/components/scene/motifs/journal";
import { LibraryMotif } from "@/components/scene/motifs/library";
import { PracticeMotif } from "@/components/scene/motifs/practice";
import { SettingsMotif } from "@/components/scene/motifs/settings";
import { useScene } from "@/components/scene/useScene";
import type { SceneMode } from "@/lib/types";

const SCENES: SceneMode[] = ["dawn", "day", "dusk", "night"];

function Control() {
  const [view, setView] = useState("month");
  return (
    <>
      <div className="dl-scene-glass">
        {["month", "week"].map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="capitalize">
            {v}
          </button>
        ))}
      </div>
      <button type="button" aria-label="Previous month" className="dl-scene-glass">‹</button>
      <button type="button" aria-label="Next month" className="dl-scene-glass">›</button>
      <button type="button" className="dl-scene-glass">Today</button>
      <select aria-label="Calendar" className="dl-scene-glass">
        <option>All calendars</option>
        <option>Festivals</option>
      </select>
    </>
  );
}

const MOTIFS = {
  calendar: { Motif: CalendarMotif, title: "January", line: "Team lunch, tomorrow at 1:00 pm" },
  library: { Motif: LibraryMotif, title: "Library", line: "Two books on the go, page 84" },
  journal: { Motif: JournalMotif, title: "Journal", line: "What stayed with you today?" },
  settings: { Motif: SettingsMotif, title: "Settings", line: "Make the day yours" },
  practice: { Motif: PracticeMotif, title: "Practice", line: "Today: morning stretch, 12 minutes" },
  family: { Motif: FamilyMotif, title: "Family", line: "Everyone at home" },
  health: { Motif: HealthMotif, title: "Health", line: "Five glasses so far" },
  money: { Motif: MoneyMotif, title: "Money", line: "This month at a glance" },
  plans: { Motif: PlansMotif, title: "Plans", line: "Two trips ahead" },
};
type Page = keyof typeof MOTIFS;

const banner = (page: Page, scene?: SceneMode) => (
  <SceneBanner
    scene={scene}
    title={
      page === "calendar" ? (
        <>
          January <span className="text-[0.56em]">2027</span>
        </>
      ) : (
        MOTIFS[page].title
      )
    }
    line={MOTIFS[page].line}
    control={<Control />}
    motif={MOTIFS[page].Motif}
  />
);

export default function ScenePreview() {
  if (process.env.NODE_ENV === "production") notFound();
  const { scene, isLive, setPreview } = useScene();
  const [dark, setDark] = useState(false);
  const [all, setAll] = useState(false);
  const [page, setPage] = useState<Page>("calendar");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setDark(q.has("dark"));
    setAll(q.has("all"));
    const m = q.get("motif");
    if (m && m in MOTIFS) setPage(m as Page);
  }, []);

  return (
    <div className="dl h-dvh overflow-y-auto" data-theme={dark ? "dark" : "light"} data-preview-scroller>
      <div className="mx-auto max-w-[1072px] space-y-5 p-4">
        <div className="flex flex-wrap gap-2">
          {SCENES.map((s) => (
            <button key={s} type="button" aria-pressed={scene === s} onClick={() => setPreview(s)} className="dl-btn h-11 px-4 capitalize">
              {s}
            </button>
          ))}
          <button type="button" onClick={() => setPreview(null)} className="dl-btn h-11 px-4">
            {isLive ? "Following the clock" : "Follow the clock"}
          </button>
          <button type="button" aria-pressed={dark} onClick={() => setDark(!dark)} className="dl-btn h-11 px-4">
            Dark
          </button>
          <button type="button" aria-pressed={all} onClick={() => setAll(!all)} className="dl-btn h-11 px-4">
            All scenes
          </button>
          {(Object.keys(MOTIFS) as Page[]).map((m) => (
            <button key={m} type="button" aria-pressed={page === m} onClick={() => setPage(m)} className="dl-btn h-11 px-4 capitalize">
              {m}
            </button>
          ))}
        </div>
        {all ? SCENES.map((s) => <div key={s}>{banner(page, s)}</div>) : banner(page)}
        {Array.from({ length: 14 }, (_, i) => (
          <section key={i} className="dl-card !rounded-[28px] p-5">
            <h2 className="dl-label">Sample card {i + 1}</h2>
            <p className="mt-2">Filler so the page scrolls, as a calendar grid and its lists would.</p>
          </section>
        ))}
      </div>
    </div>
  );
}
