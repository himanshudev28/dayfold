"use client";

import React, { useEffect, useRef } from "react";
import { PlannerProvider, usePlanner } from "@/lib/store";
import { AppRail } from "@/components/shell/AppRail";
import { DayNotesSidebar } from "@/components/shell/DayNotesSidebar";
import {
  CloseDayModal,
  CommandPalette,
  LiveToast,
  QuickAddModal,
} from "@/components/shell/Modals";
import { ConfettiLayer } from "@/components/shared/ConfettiBurst";
import { BlockDetailDrawer } from "@/components/shared/Drawers";
import { ScrollRevealObserver } from "@/components/shared/ScrollReveal";
import { TodayView } from "@/components/views/TodayView";
import { CalendarView } from "@/components/views/CalendarView";
import { PlansView } from "@/components/views/PlansView";
import { HealthView } from "@/components/views/HealthView";
import { MoneyView } from "@/components/views/MoneyView";
import { FamilyView } from "@/components/views/FamilyView";
import { LibraryView } from "@/components/views/LibraryView";
import { JournalView } from "@/components/views/JournalView";

function WorkspaceShell() {
  const { state, activeView, selectedBlockId, setSelectedBlockId } = usePlanner();
  const mainRef = useRef<HTMLElement>(null);
  const selectedBlock = selectedBlockId
    ? state.blocks.find((b) => b.id === selectedBlockId) || null
    : null;

  useEffect(() => {
    document.body.setAttribute("data-theme", state.theme);
  }, [state.theme]);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [activeView]);

  return (
    <div
      data-theme={state.theme}
      className="dl relative flex h-dvh w-full overflow-hidden bg-[var(--dl-bg)] text-[var(--dl-ink)]"
    >
      <AppRail />

      <main
        ref={mainRef}
        className="dl-scroll relative min-w-0 flex-1 overflow-y-auto px-4 pt-4 pb-24 md:px-6 md:pt-4 md:pb-10"
      >
        <div key={activeView} className="dl-stagger">
          {activeView === "today" && <TodayView />}
          {activeView === "calendar" && <CalendarView />}
          {activeView === "plans" && <PlansView />}
          {activeView === "health" && <HealthView />}
          {activeView === "money" && <MoneyView />}
          {activeView === "family" && <FamilyView />}
          {activeView === "library" && <LibraryView />}
          {activeView === "journal" && <JournalView />}
        </div>
      </main>

      <DayNotesSidebar />

      <QuickAddModal />
      <CommandPalette />
      <CloseDayModal />
      <LiveToast />
      <ConfettiLayer />
      <BlockDetailDrawer
        block={selectedBlock}
        onClose={() => setSelectedBlockId(null)}
      />
      <ScrollRevealObserver containerRef={mainRef} activeView={activeView} />
    </div>
  );
}

export function DayPlannerApp() {
  return (
    <PlannerProvider>
      <WorkspaceShell />
    </PlannerProvider>
  );
}
