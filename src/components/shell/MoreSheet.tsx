"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Moon, NotebookPen, Search, Settings, Sun } from "lucide-react";
import { usePlanner } from "@/lib/store";
import { ViewId } from "@/lib/types";
import { AccountGlyph } from "./Account";
import { useDialog } from "./useDialog";

/** Phones have no rail: the pages the bar has no room for, and everything else it offers, live here. */
export function MoreSheet({
  open,
  pages,
  onClose,
  onAccount,
}: {
  open: boolean;
  pages: { id: ViewId; label: string; icon: React.ComponentType<{ className?: string }> }[];
  onClose: () => void;
  onAccount: () => void;
}) {
  const { account, state, activeView, setCommandOpen, toggleTheme, setNotesDrawerOpen, setActiveView } = usePlanner();
  const ref = useDialog<HTMLDivElement>(open, onClose);
  const then = (run: () => void) => () => {
    onClose();
    run();
  };
  const items: { label: string; icon: React.ReactNode; run: () => void; current?: boolean }[] = [
    ...pages.map((page) => ({
      label: page.label,
      icon: <page.icon className="h-[18px] w-[18px]" />,
      run: () => setActiveView(page.id),
      current: activeView === page.id,
    })),
    { label: account ? "Account" : "Account and sign in", icon: <AccountGlyph size={24} />, run: onAccount },
    { label: "Search", icon: <Search className="h-[18px] w-[18px]" />, run: () => setCommandOpen(true) },
    {
      label: state.theme === "light" ? "Dark mode" : "Light mode",
      icon: state.theme === "light" ? <Moon className="h-[18px] w-[18px]" /> : <Sun className="h-[18px] w-[18px]" />,
      run: toggleTheme,
    },
    { label: "Day notes", icon: <NotebookPen className="h-[18px] w-[18px]" />, run: () => setNotesDrawerOpen(true) },
    {
      label: "Settings",
      icon: <Settings className="h-[18px] w-[18px]" />,
      run: () => setActiveView("settings"),
      current: activeView === "settings",
    },
  ];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end md:hidden">
          <motion.button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#0e1530]/40 backdrop-blur-xs"
          />
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label="More"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="relative z-10 max-h-[calc(100dvh-24px)] w-full overflow-y-auto rounded-t-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-3 pb-[calc(12px+env(safe-area-inset-bottom))] shadow-2xl"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                aria-current={item.current ? "page" : undefined}
                onClick={then(item.run)}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left text-[14px] font-medium hover:bg-[var(--dl-surface-2)] ${
                  item.current ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink)]"
                }`}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--dl-surface-2)] text-[var(--dl-ink-2)]">
                  {item.icon}
                </span>
                {item.label}
              </button>
            ))}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
