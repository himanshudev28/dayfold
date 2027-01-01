"use client";

import React, { Suspense, useDeferredValue, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { MotionConfig } from "framer-motion";
import { INITIAL_STATE } from "@/lib/seed";
import { PlannerProvider, usePlanner } from "@/lib/store";
import { AppRail } from "@/components/shell/AppRail";
import { DayNotesSidebar } from "@/components/shell/DayNotesSidebar";
import { LoadingView } from "@/components/shell/LoadingView";
import {
  CloseDayModal,
  CommandPalette,
  LiveToast,
  QuickAddModal,
  ResetDialog,
  SaveNotice,
} from "@/components/shell/Modals";
import { endAccountStart, endDarkStart } from "@/components/shell/darkStart";
import { PwaLayer } from "@/components/shell/Pwa";
import { PushSync } from "@/lib/push/client";
import { ConfettiLayer } from "@/components/shared/ConfettiBurst";
import { BlockDetailDrawer } from "@/components/shared/Drawers";
import { ItemEditor } from "@/components/shared/ItemEditor";
import { ScrollRevealObserver } from "@/components/shared/ScrollReveal";
import { TodayView } from "@/components/views/TodayView";
import { VIEW_LOADERS, preloadView } from "@/components/views/loaders";

// Today is in the first load; the other views arrive when first needed or when the browser is idle
const CalendarView = dynamic(() => VIEW_LOADERS.calendar().then((m) => m.CalendarView));
const PlansView = dynamic(() => VIEW_LOADERS.plans().then((m) => m.PlansView));
const HealthView = dynamic(() => VIEW_LOADERS.health().then((m) => m.HealthView));
const MoneyView = dynamic(() => VIEW_LOADERS.money().then((m) => m.MoneyView));
const FamilyView = dynamic(() => VIEW_LOADERS.family().then((m) => m.FamilyView));
const LibraryView = dynamic(() => VIEW_LOADERS.library().then((m) => m.LibraryView));
const JournalView = dynamic(() => VIEW_LOADERS.journal().then((m) => m.JournalView));
const SettingsView = dynamic(() => VIEW_LOADERS.settings().then((m) => m.SettingsView));

function WorkspaceShell() {
  const {
    state,
    activeView,
    selectedBlockId,
    setSelectedBlockId,
    owner,
    mode,
    quickAddOpen,
    setQuickAddOpen,
    commandOpen,
    setCommandOpen,
    closeDayOpen,
    setCloseDayOpen,
    notesDrawerOpen,
    setNotesDrawerOpen,
    editing,
    setEditing,
    resetOpen,
    cancelReset,
  } = usePlanner();
  const mainRef = useRef<HTMLElement>(null);
  // A deferred switch keeps the old view on screen until the new one has arrived: no blank frame
  const shownView = useDeferredValue(activeView);

  useEffect(() => {
    const warm = () => (Object.keys(VIEW_LOADERS) as (keyof typeof VIEW_LOADERS)[]).forEach(preloadView);
    if (!("requestIdleCallback" in window)) {
      const later = setTimeout(warm, 1500); // Safari has no idle callback
      return () => clearTimeout(later);
    }
    const idle = window.requestIdleCallback(warm, { timeout: 4000 });
    return () => window.cancelIdleCallback(idle);
  }, []);
  /* While an account's planner is expected, the guest's one behind it is neither
     shown nor changed, unless it is asked for, for this visit */
  const [useDevice, setUseDevice] = useState(false);
  const held = mode === "loading" && !useDevice;
  useEffect(() => {
    if (mode !== "loading") setUseDevice(false);
  }, [mode]);
  // Shortcuts and the phone's More menu can still ask for a window: it does not wait to pop up later
  useEffect(() => {
    if (!held) return;
    setQuickAddOpen(false);
    setCommandOpen(false);
    setCloseDayOpen(false);
    setNotesDrawerOpen(false);
    setSelectedBlockId(null);
    setEditing(null);
    cancelReset();
  }, [
    held,
    quickAddOpen,
    commandOpen,
    closeDayOpen,
    notesDrawerOpen,
    selectedBlockId,
    editing,
    resetOpen,
    setQuickAddOpen,
    setCommandOpen,
    setCloseDayOpen,
    setNotesDrawerOpen,
    setSelectedBlockId,
    setEditing,
    cancelReset,
  ]);

  const selectedBlock = selectedBlockId
    ? state.blocks.find((b) => b.id === selectedBlockId) || null
    : null;

  useEffect(() => {
    document.body.setAttribute("data-theme", state.theme);
    // The bar around the page follows the app's theme, not the phone's. Same colours as --dl-bg
    const bar = state.theme === "dark" ? "#0b0f1e" : "#f2f4fa";
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", bar));
  }, [state.theme]);

  // The first render shows the day the page was built with, always in light
  const loaded = state !== INITIAL_STATE;
  useEffect(() => {
    if (!loaded) return;
    endDarkStart(state.theme);
    endAccountStart();
  }, [loaded, state.theme]);

  // Held briefly after the saved planner lands, so nothing glides from the demo day to it
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    const later = setTimeout(() => setSettled(true), 100);
    return () => clearTimeout(later);
  }, [loaded]);

  return (
    <div
      data-theme={state.theme}
      data-settling={settled ? undefined : ""}
      className="dl relative flex h-dvh w-full overflow-hidden pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] bg-[var(--dl-bg)] text-[var(--dl-ink)]"
    >
      <AppRail held={held} />

      <main
        ref={mainRef}
        className="dl-scroll relative min-w-0 flex-1 overflow-y-auto px-4 pt-4 pb-[calc(96px+env(safe-area-inset-bottom))] md:px-6 md:pt-4 md:pb-10"
      >
        {/* Asked for above: say whose this is, and where edits to it go */}
        {mode === "loading" && useDevice && (
          <p
            role="status"
            className="mb-4 rounded-2xl bg-[var(--dl-surface)] px-4 py-3 text-[13px] text-[var(--dl-ink-2)] shadow-[var(--dl-shadow)]"
          >
            This is this device&apos;s own planner, not your account&apos;s. Changes made now stay on this device.
          </p>
        )}
        <Suspense fallback={null}>
          <div key={shownView} className="dl-stagger">
            {/* Settings holds nothing of the planner's, so it stays */}
            {held && shownView !== "settings" ? (
              <LoadingView onUseDevice={() => setUseDevice(true)} />
            ) : (
              <>
                {shownView === "today" && <TodayView />}
                {shownView === "calendar" && <CalendarView />}
                {shownView === "plans" && <PlansView />}
                {shownView === "health" && <HealthView />}
                {shownView === "money" && <MoneyView />}
                {shownView === "family" && <FamilyView />}
                {shownView === "library" && <LibraryView />}
                {shownView === "journal" && <JournalView />}
                {shownView === "settings" && <SettingsView />}
              </>
            )}
          </div>
          {/* Inside the boundary: it changes card styles, so the page must have hydrated first */}
          {!held && <ScrollRevealObserver containerRef={mainRef} activeView={shownView} />}
        </Suspense>
      </main>

      {held ? (
        // The sidebar's room, empty, so the page does not jump when the planner arrives
        <div aria-hidden="true" className="hidden h-full w-[370px] shrink-0 py-4 pr-4 xl:block">
          <div className="h-full rounded-[26px] bg-[var(--dl-surface)] shadow-[var(--dl-shadow)]" />
        </div>
      ) : (
        <>
          {/* By owner: nothing half-typed stays for the next person here */}
          <DayNotesSidebar key={owner} />

          <QuickAddModal />
          <CommandPalette />
          <CloseDayModal />
          <LiveToast />
          <ResetDialog />
          <BlockDetailDrawer block={selectedBlock} onClose={() => setSelectedBlockId(null)} />
          <ItemEditor />
        </>
      )}
      <SaveNotice />
      <PwaLayer />
      <PushSync />
      <ConfettiLayer />
    </div>
  );
}

export function DayPlannerApp() {
  return (
    <MotionConfig reducedMotion="user">
      <PlannerProvider>
        <WorkspaceShell />
      </PlannerProvider>
    </MotionConfig>
  );
}
