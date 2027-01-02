"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  BookOpen,
  Calendar,
  HeartPulse,
  Home,
  Menu,
  Moon,
  Mountain,
  NotebookPen,
  PenLine,
  PersonStanding,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sun,
  Users,
  Wallet,
} from "lucide-react";
import { usePlanner } from "@/lib/store";
import { ViewId } from "@/lib/types";
import { preloadView } from "@/components/views/loaders";
import { accountName } from "@/lib/cloud/auth";
import { tickedShare, visiblePages } from "@/lib/look";
import { prefsOf } from "@/lib/planner-docs";
import { SELF_ID, selfLook } from "@/lib/selfLook";
import { AccountGlyph, AccountPanel, FirstSignInDialog, useAccountLabel } from "./Account";
import { MoreSheet } from "./MoreSheet";
import { RailTip } from "./RailTip";

interface NavItem {
  id: ViewId;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "today", label: "Today", icon: Home },
  { id: "calendar", label: "Calendar", icon: Calendar },
  { id: "plans", label: "Plans", icon: Mountain },
  { id: "health", label: "Health", icon: HeartPulse },
  { id: "practice", label: "Practice", icon: PersonStanding },
  { id: "money", label: "Money", icon: Wallet },
  { id: "family", label: "Family", icon: Users },
  { id: "library", label: "Library", icon: BookOpen },
  { id: "journal", label: "Journal", icon: PenLine },
];
/** Apart from the main views: the gear on the rail, More on a phone, and the command palette. */
export const SETTINGS_ITEM: NavItem = { id: "settings", label: "Settings", icon: Settings };

/** `held`: an account's planner is still loading, so nothing of the one behind it shows or takes input. */
export function AppRail({ held = false }: { held?: boolean }) {
  const {
    state,
    activeView,
    setActiveView,
    setQuickAddOpen,
    setCommandOpen,
    toggleTheme,
    requestReset,
    setNotesDrawerOpen,
    account,
    syncStatus,
    todayKey,
  } = usePlanner();
  const [accountOpen, setAccountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const accountLabel = useAccountLabel();
  const onSettings = activeView === SETTINGS_ITEM.id;
  // On a short window the rail scrolls and cuts the labels off (globals.css, ".dl-tip")
  const [short, setShort] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-height: 650px)");
    const check = () => setShort(query.matches);
    check();
    query.addEventListener("change", check);
    return () => query.removeEventListener("change", check);
  }, []);
  /** The browser's own tooltip, only where the rail's label cannot show. */
  const title = (label: string) => (short ? label : undefined);
  // Resetting to the demo would overwrite the online copy
  const canReset = !held && !account && syncStatus === "off";
  // While held, the planner behind is not the one to go by
  const pages = held ? NAV_ITEMS : visiblePages(state, NAV_ITEMS);
  // Buttons in the rail: the pages, then quick add, search, account, settings, theme, and reset
  const buttons = pages.length + 5 + (canReset ? 1 : 0);
  // A phone fits eight buttons at 44px or more: seven pages and More, which holds the rest
  const barPages = pages.slice(0, 7);
  const morePages = pages.slice(7);
  const inMore = onSettings || morePages.some((p) => p.id === activeView);

  const chosen = held ? undefined : prefsOf(state);
  const member = state.family?.find((m) => m.id === SELF_ID);
  const self = selfLook(member ?? { name: "You", avatar: "" }, account);
  const name = chosen?.name ?? self.name;
  const photo = chosen?.photo ?? self.avatar;
  const [brokenPhoto, setBrokenPhoto] = useState("");
  const profile = held
    ? ""
    : `Settings · ${tickedShare(state, todayKey)}% of today's list ticked · Level ${state.level}, ${state.xp}/100 XP`;

  const button =
    "group relative flex h-[var(--rail-btn)] w-[var(--rail-btn)] shrink-0 items-center justify-center rounded-2xl cursor-pointer";
  const plain = `${button} text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)]`;
  // One highlight, which glides to whichever page is open
  const highlight = (
    <motion.span
      layoutId="rail-highlight"
      aria-hidden="true"
      className="absolute inset-0 bg-[var(--dl-primary-soft)]"
      style={{ borderRadius: 16 }}
      transition={{ type: "spring", stiffness: 280, damping: 26 }}
    />
  );

  const xpCircumference = 2 * Math.PI * 20;
  const xpOffset = xpCircumference * (1 - Math.min(100, state.xp) / 100);

  return (
    <>
      {/* Desktop Icon Rail: a card floating on the page */}
      <aside
        // Buttons shrink on short windows. The rest is --rail-rest of padding, margins and the
        // picture (less above 820px) and a 6px gap for each button
        style={{ "--rail-btn": `clamp(31px, calc((100dvh - var(--rail-rest) - env(safe-area-inset-top)) / ${buttons} - 6px), 44px)` } as React.CSSProperties}
        className="hidden md:flex w-[84px] shrink-0 py-4 pl-4 z-20 select-none [--rail-rest:126px] [@media(max-height:820px)]:py-2 [@media(max-height:820px)]:[--rail-rest:88px]"
      >
        <div className="flex w-[68px] flex-col items-center justify-between rounded-[26px] bg-[var(--dl-surface)] py-4 shadow-[var(--dl-shadow)] [@media(max-height:820px)]:py-2 [@media(max-height:650px)]:overflow-y-auto">
          <div className="flex flex-col items-center">
            <button
              type="button"
              aria-label="Quick add"
              title={title("Quick add (N)")}
              disabled={held}
              onClick={() => setQuickAddOpen(true)}
              className={`${button} mb-[18px] !rounded-full shadow-md transition-transform hover:scale-110 active:scale-95 disabled:cursor-default disabled:opacity-40 disabled:hover:scale-100 [@media(max-height:820px)]:mb-3`}
              style={{ background: "var(--dl-fill)", color: "var(--dl-on-fill)" }}
            >
              <Plus
                className="h-5 w-5 transition-transform duration-300 group-hover:rotate-90 motion-reduce:rotate-0"
                strokeWidth={2.2}
              />
              <RailTip>Quick add (N)</RailTip>
            </button>

            <button
              type="button"
              aria-label="Search and commands"
              title={title("Search and commands (⌘K)")}
              disabled={held}
              onClick={() => setCommandOpen(true)}
              className={`${button} mb-3.5 text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-primary)] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent`}
            >
              <Search className="h-[19px] w-[19px]" strokeWidth={1.9} />
              <RailTip>Search and commands (⌘K)</RailTip>
            </button>

            <nav aria-label="Primary" className="flex flex-col items-center gap-[6px]">
              {pages.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.label}
                    title={title(item.label)}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setActiveView(item.id)}
                    onPointerEnter={() => preloadView(item.id)}
                    onFocus={() => preloadView(item.id)}
                    className={`${button} ${active ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"}`}
                  >
                    {active && highlight}
                    <Icon className="dl-hop-icon relative h-[19px] w-[19px]" strokeWidth={active ? 2.1 : 1.75} />
                    <RailTip>{item.label}</RailTip>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button type="button" aria-label={accountLabel} title={title(account ? accountName(account) : "Sign in")} aria-haspopup="dialog" onClick={() => setAccountOpen(true)} className={plain}>
              <AccountGlyph />
              <RailTip>{account ? accountName(account) : "Sign in"}</RailTip>
            </button>

            <button
              type="button"
              aria-label={SETTINGS_ITEM.label}
              title={title(SETTINGS_ITEM.label)}
              aria-current={onSettings ? "page" : undefined}
              onClick={() => setActiveView(SETTINGS_ITEM.id)}
              onPointerEnter={() => preloadView(SETTINGS_ITEM.id)}
              onFocus={() => preloadView(SETTINGS_ITEM.id)}
              className={onSettings ? `${button} text-[var(--dl-primary)]` : plain}
            >
              {onSettings && highlight}
              <SETTINGS_ITEM.icon className="relative h-[19px] w-[19px]" strokeWidth={onSettings ? 2.1 : 1.8} />
              <RailTip>{SETTINGS_ITEM.label}</RailTip>
            </button>

            <button
              type="button"
              aria-label={state.theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              title={title(state.theme === "light" ? "Dark mode" : "Light mode")}
              onClick={toggleTheme}
              className={plain}
            >
              {state.theme === "light" ? (
                <Moon className="h-[19px] w-[19px]" strokeWidth={1.8} />
              ) : (
                <Sun className="h-[19px] w-[19px]" strokeWidth={1.8} />
              )}
              <RailTip>{state.theme === "light" ? "Dark mode" : "Light mode"}</RailTip>
            </button>

            {canReset && (
              <button type="button" aria-label="Reset demo day" title={title("Reset demo day")} onClick={requestReset} className={plain}>
                <RotateCcw className="h-[18px] w-[18px]" strokeWidth={1.8} />
                <RailTip>Reset demo day</RailTip>
              </button>
            )}

            {/* Their picture, with the level around it. Its room is kept while the planner loads */}
            <button
              type="button"
              aria-label={`Your profile. ${profile}`}
              title={title(profile)}
              onClick={() => setActiveView(SETTINGS_ITEM.id)}
              onPointerEnter={() => preloadView(SETTINGS_ITEM.id)}
              onFocus={() => preloadView(SETTINGS_ITEM.id)}
              className={`group relative mt-1 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full ${held ? "invisible" : ""}`}
            >
              <RailTip>{profile}</RailTip>
              <svg aria-hidden="true" viewBox="0 0 44 44" className="absolute inset-0 h-11 w-11 -rotate-90">
                <circle cx="22" cy="22" r="20" fill="none" stroke="var(--dl-line)" strokeWidth="3" />
                <circle
                  cx="22"
                  cy="22"
                  r="20"
                  fill="none"
                  stroke="var(--dl-mint)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={xpCircumference}
                  strokeDashoffset={xpOffset}
                  style={{ transition: "stroke-dashoffset 0.5s ease" }}
                />
              </svg>
              <span
                className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full text-[13px] font-bold"
                style={{ background: "var(--dl-fill)", color: "var(--dl-on-fill)" }}
              >
                {!held && photo && photo !== brokenPhoto ? (
                  <img
                    src={photo}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenPhoto(photo)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  !held && Array.from(name)[0]?.toUpperCase()
                )}
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Below xl the Day notes panel opens from a dock. On a phone it would lie on Settings'
          switches, and More opens the notes there */}
      {!held && <div className={`${onSettings ? "max-md:hidden " : ""}fixed bottom-[calc(72px+env(safe-area-inset-bottom))] md:bottom-5 right-[calc(16px+env(safe-area-inset-right))] z-30 flex xl:hidden rounded-full bg-[var(--dl-surface)] p-1.5 shadow-[0_14px_34px_-14px_rgba(14,21,48,0.45)]`}>
        <button
          type="button"
          onClick={() => setNotesDrawerOpen(true)}
          className="flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-semibold text-white transition-transform hover:scale-105 active:scale-95 cursor-pointer"
          style={{ background: "var(--dl-ai)" }}
        >
          <NotebookPen className="h-4 w-4" strokeWidth={2} />
          <span>Notes</span>
        </button>
      </div>}

      {/* Mobile Floating Quick Add FAB */}
      {!onSettings && <button
        type="button"
        aria-label="Quick add mobile"
        disabled={held}
        onClick={() => setQuickAddOpen(true)}
        className="disabled:opacity-40 fixed bottom-[calc(132px+env(safe-area-inset-bottom))] right-[calc(16px+env(safe-area-inset-right))] z-30 flex md:hidden h-12 w-12 items-center justify-center rounded-full shadow-lg cursor-pointer"
        style={{ background: "var(--dl-fill)", color: "var(--dl-on-fill)" }}
      >
        <Plus className="h-5 w-5" strokeWidth={2.3} />
      </button>}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex md:hidden items-center border-t border-[var(--dl-line)] bg-[var(--dl-surface)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm"
      >
        {barPages.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => setActiveView(item.id)}
                  onPointerEnter={() => preloadView(item.id)}
                  onFocus={() => preloadView(item.id)}
              className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[9px] font-semibold tracking-tight cursor-pointer ${
                active ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.75} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setMoreOpen(true)}
          className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[9px] font-semibold tracking-tight cursor-pointer ${
            inMore ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"
          }`}
        >
          <Menu className="h-5 w-5" strokeWidth={inMore ? 2.2 : 1.75} />
          <span className="truncate">More</span>
        </button>
      </nav>

      <MoreSheet open={moreOpen} pages={morePages} onClose={() => setMoreOpen(false)} onAccount={() => setAccountOpen(true)} />
      <AccountPanel open={accountOpen} onClose={() => setAccountOpen(false)} />
      <FirstSignInDialog />
    </>
  );
}
