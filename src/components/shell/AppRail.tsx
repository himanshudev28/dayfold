"use client";

import React, { useState } from "react";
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
import { AccountGlyph, AccountPanel, FirstSignInDialog, MoreSheet, useAccountLabel } from "./Account";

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
  { id: "money", label: "Money", icon: Wallet },
  { id: "family", label: "Family", icon: Users },
  { id: "library", label: "Library", icon: BookOpen },
  { id: "journal", label: "Journal", icon: PenLine },
];
/** Apart from the main views: the gear on the rail, More on a phone, and the command palette. */
export const SETTINGS_ITEM: NavItem = { id: "settings", label: "Settings", icon: Settings };

export function AppRail() {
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
  } = usePlanner();
  const [accountOpen, setAccountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const accountLabel = useAccountLabel();
  const onSettings = activeView === SETTINGS_ITEM.id;
  // Resetting to the demo would overwrite the online copy
  const canReset = !account && syncStatus === "off";

  const xpCircumference = 2 * Math.PI * 16;
  const xpOffset = xpCircumference * (1 - Math.min(100, state.xp) / 100);

  return (
    <>
      {/* Desktop Icon Rail */}
      <aside
        // Buttons shrink on short windows: 14 of them, and 160px of level ring and gaps
        style={{ "--rail-btn": "clamp(32px, calc((100dvh - 160px - env(safe-area-inset-top)) / 14), 44px)" } as React.CSSProperties}
        className="hidden md:flex w-[84px] shrink-0 flex-col items-center justify-between border-r border-[var(--dl-line)] bg-[var(--dl-surface)] py-8 px-3 z-20 select-none [@media(max-height:820px)]:py-3 [@media(max-height:606px)]:overflow-y-auto"
      >
        <div className="flex flex-col items-center">
          <button
            type="button"
            aria-label="Quick add"
            title="Quick add (N)"
            onClick={() => setQuickAddOpen(true)}
            className="mb-3 flex h-[var(--rail-btn)] w-[var(--rail-btn)] items-center justify-center rounded-full text-white shadow-md transition-transform hover:scale-110 active:scale-95 cursor-pointer"
            style={{ background: "var(--dl-primary)" }}
          >
            <Plus className="h-5 w-5" strokeWidth={2.2} />
          </button>

          <button
            type="button"
            aria-label="Search and commands"
            title="Search and commands (⌘K)"
            onClick={() => setCommandOpen(true)}
            className="mb-3 flex h-[var(--rail-btn)] w-[var(--rail-btn)] items-center justify-center rounded-2xl text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-primary)] cursor-pointer"
          >
            <Search className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </button>

          <nav aria-label="Primary" className="flex flex-col items-center gap-[6px]">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={item.label}
                  title={item.label}
                  onClick={() => setActiveView(item.id)}
                  onPointerEnter={() => preloadView(item.id)}
                  onFocus={() => preloadView(item.id)}
                  className={`group relative flex h-[var(--rail-btn)] w-[var(--rail-btn)] items-center justify-center rounded-2xl transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]"
                      : "text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)]"
                  }`}
                >
                  <Icon className="dl-hop-icon h-[19px] w-[19px]" strokeWidth={active ? 2.1 : 1.75} />
                  <span className="pointer-events-none absolute left-[56px] z-50 whitespace-nowrap rounded-lg bg-[var(--dl-ink)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dl-bg)] opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 [@media(max-height:606px)]:hidden">
                    {item.label}
                  </span>
                  <span className="sr-only">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            aria-label={accountLabel}
            aria-haspopup="dialog"
            title={account ? accountName(account) : "Sign in"}
            onClick={() => setAccountOpen(true)}
            className="flex h-[var(--rail-btn)] w-[var(--rail-btn)] items-center justify-center rounded-2xl text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)] cursor-pointer"
          >
            <AccountGlyph />
          </button>

          <button
            type="button"
            aria-label={SETTINGS_ITEM.label}
            title={SETTINGS_ITEM.label}
            onClick={() => setActiveView(SETTINGS_ITEM.id)}
            onPointerEnter={() => preloadView(SETTINGS_ITEM.id)}
            onFocus={() => preloadView(SETTINGS_ITEM.id)}
            className={`flex h-[var(--rail-btn)] w-[var(--rail-btn)] items-center justify-center rounded-2xl transition-colors cursor-pointer ${
              onSettings
                ? "bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]"
                : "text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)]"
            }`}
          >
            <SETTINGS_ITEM.icon className="h-[19px] w-[19px]" strokeWidth={onSettings ? 2.1 : 1.8} />
          </button>

          <button
            type="button"
            aria-label={state.theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            title={state.theme === "light" ? "Dark mode" : "Light mode"}
            onClick={toggleTheme}
            className="flex h-[var(--rail-btn)] w-[var(--rail-btn)] items-center justify-center rounded-2xl text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)] cursor-pointer"
          >
            {state.theme === "light" ? (
              <Moon className="h-[19px] w-[19px]" strokeWidth={1.8} />
            ) : (
              <Sun className="h-[19px] w-[19px]" strokeWidth={1.8} />
            )}
          </button>

          {canReset && (
            <button
              type="button"
              aria-label="Reset demo day"
              title="Reset demo day"
              onClick={requestReset}
              className="flex h-[var(--rail-btn)] w-[var(--rail-btn)] items-center justify-center rounded-2xl text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)] cursor-pointer"
            >
              <RotateCcw className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
          )}

          <div
            title={`Level ${state.level} · ${state.xp}/100 XP`}
            className="relative mt-1 flex h-10 w-10 items-center justify-center"
          >
            <svg viewBox="0 0 40 40" className="h-10 w-10 -rotate-90">
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                stroke="var(--dl-line)"
                strokeWidth="3"
              />
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                stroke="var(--dl-mint)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={xpCircumference}
                strokeDashoffset={xpOffset}
                style={{ transition: "stroke-dashoffset 0.5s ease" }}
              />
            </svg>
            <span className="absolute text-[11px] font-bold text-[var(--dl-ink)]">
              {state.level}
            </span>
          </div>
        </div>
      </aside>

      {/* Tablet / Mobile Floating Notes Button (<xl) */}
      <button
        type="button"
        onClick={() => setNotesDrawerOpen(true)}
        className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] md:bottom-6 right-[calc(16px+env(safe-area-inset-right))] z-30 flex xl:hidden items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-white shadow-lg transition-transform hover:scale-105 active:scale-95 cursor-pointer"
        style={{ background: "var(--dl-ai)" }}
      >
        <NotebookPen className="h-4 w-4" strokeWidth={2} />
        <span>Notes</span>
      </button>

      {/* Mobile Floating Quick Add FAB */}
      <button
        type="button"
        aria-label="Quick add mobile"
        onClick={() => setQuickAddOpen(true)}
        className="fixed bottom-[calc(132px+env(safe-area-inset-bottom))] right-[calc(16px+env(safe-area-inset-right))] z-30 flex md:hidden h-12 w-12 items-center justify-center rounded-full text-white shadow-lg cursor-pointer"
        style={{ background: "var(--dl-primary)" }}
      >
        <Plus className="h-5 w-5" strokeWidth={2.3} />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex md:hidden items-center justify-around border-t border-[var(--dl-line)] bg-[var(--dl-surface)]/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
                  onPointerEnter={() => preloadView(item.id)}
                  onFocus={() => preloadView(item.id)}
              className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[9px] font-semibold tracking-tight cursor-pointer ${
                active ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"
              }`}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.75} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setMoreOpen(true)}
          className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[9px] font-semibold tracking-tight cursor-pointer ${
            onSettings ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"
          }`}
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={onSettings ? 2.2 : 1.75} />
          <span className="truncate">More</span>
        </button>
      </nav>

      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} onAccount={() => setAccountOpen(true)} />
      <AccountPanel open={accountOpen} onClose={() => setAccountOpen(false)} />
      <FirstSignInDialog />
    </>
  );
}
