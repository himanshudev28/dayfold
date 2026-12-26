"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { INITIAL_STATE, SPANISH_CARDS } from "./seed";
import {
  PlannerState,
  SceneMode,
  ToastItem,
  ViewId,
  WeatherMode,
} from "./types";

const STORAGE_KEY = "smartduke_planner_himanshu_v2";

interface PlannerContextValue {
  state: PlannerState;
  activeView: ViewId;
  setActiveView: (v: ViewId) => void;
  now: Date;
  toast: ToastItem | null;
  dismissToast: () => void;
  showToast: (t: Omit<ToastItem, "id">) => void;
  quickAddOpen: boolean;
  setQuickAddOpen: (v: boolean) => void;
  commandOpen: boolean;
  setCommandOpen: (v: boolean) => void;
  closeDayOpen: boolean;
  setCloseDayOpen: (v: boolean) => void;
  notesDrawerOpen: boolean;
  setNotesDrawerOpen: (v: boolean) => void;
  selectedBlockId: string | null;
  setSelectedBlockId: (id: string | null) => void;
  toggleTheme: () => void;
  setScene: (s: SceneMode) => void;
  cycleWeather: () => void;
  resetDemo: () => void;
  addXp: (amount: number) => void;
  addWater: (delta?: number) => void;
  addSteps: (delta: number) => void;
  toggleTask: (id: string) => void;
  toggleStarTask: (id: string) => void;
  toggleSubtask: (taskId: string, subId: string) => void;
  addTask: (title: string, category?: string, duration?: string) => void;
  moveBlock: (id: string, newStartMin: number) => void;
  updateBlock: (id: string, patch: Partial<PlannerState["blocks"][number]>) => void;
  deleteBlock: (id: string) => void;
  addMilestone: (goalId: string, text: string) => void;
  deleteMilestone: (goalId: string, milestoneId: string) => void;
  updateBook: (bookId: string, patch: Partial<PlannerState["books"][number]>) => void;
  toggleHabitDay: (habitId: string, dayIdx: number) => void;
  toggleHabitToday: (habitId: string) => void;
  setMood: (idx: number) => void;
  addNote: (text: string) => void;
  completeFocusSession: () => void;
  toggleExerciseSet: (exId: string, setIdx: number) => void;
  setSleepTimes: (bedMin: number, wakeMin: number) => void;
  incrementPlate: (key: keyof PlannerState["plate"]) => void;
  toggleGrocery: (id: string) => void;
  toggleMilestone: (goalId: string, milestoneId: string) => void;
  selectGoal: (goalId: string) => void;
  addGoal: (title: string, tagline: string) => void;
  addExpense: (
    label: string,
    amount: number,
    category: PlannerState["expenses"][number]["category"]
  ) => void;
  payBill: (billId: string) => void;
  depositJar: (jarId: string, amount: number) => void;
  passTurnChore: (choreId: string) => void;
  toggleBirthdayGift: (bdId: string, giftId: string) => void;
  toggleSharedListItem: (id: string) => void;
  addSharedListItem: (list: "chores" | "groceries", text: string, assigneeId: string) => void;
  waterPlant: (plantId: string) => void;
  advancePlantsDays: (days: number) => void;
  advanceContactsDays: (days: number) => void;
  callContact: (id: string) => void;
  updateBookPage: (bookId: string, page: number) => void;
  finishCurrentBook: () => void;
  startQueuedBook: (bookId: string) => void;
  reorderBookQueue: (fromIdx: number, toIdx: number) => void;
  answerFlashcard: (gotIt: boolean) => void;
  saveGratitude: (items: string[]) => void;
  addJournalEntry: (
    title: string,
    body: string,
    mood: PlannerState["journalEntries"][number]["mood"],
    tags: string[]
  ) => void;
  plantGardenSeed: () => void;
  addCalendarEvent: (
    title: string,
    date: string,
    category: PlannerState["calendarEvents"][number]["category"],
    kind: "event" | "task",
    time?: string
  ) => void;
  moveCalendarEvent: (eventId: string, newDate: string) => void;
  toggleCalendarEvent: (eventId: string) => void;
  scheduleUnscheduled: (title: string, date: string) => void;
  parseQuickAdd: (text: string, mode?: string) => void;
}

const VALID_VIEWS: ViewId[] = [
  "today",
  "calendar",
  "plans",
  "health",
  "money",
  "family",
  "library",
  "journal",
];

const CATEGORY_TONE: Record<
  PlannerState["calendarEvents"][number]["category"],
  PlannerState["calendarEvents"][number]["tone"]
> = {
  Work: "blue",
  Me: "violet",
  Family: "pink",
  Health: "green",
  Money: "sun",
  Trips: "coral",
};

// Seed events that duplicated tasks already in Today's list
const RETIRED_EVENT_IDS = new Set(["ce11", "ce12"]);

/**
 * Saved state replaces the seed wholesale, so returning visitors would miss newly
 * seeded events. Refresh seed events (keeping any moved date / done tick) and
 * keep everything the user added, only realigning its colour with its category.
 */
function mergeCalendarEvents(saved: unknown): PlannerState["calendarEvents"] {
  if (!Array.isArray(saved)) return INITIAL_STATE.calendarEvents;
  const events = saved as PlannerState["calendarEvents"];
  const savedById = new Map(events.map((e) => [e.id, e]));
  const seedIds = new Set(INITIAL_STATE.calendarEvents.map((e) => e.id));
  return [
    ...INITIAL_STATE.calendarEvents.map((seed) => {
      const prev = savedById.get(seed.id);
      return prev ? { ...seed, date: prev.date, done: prev.done } : seed;
    }),
    ...events
      .filter((e) => !seedIds.has(e.id) && !RETIRED_EVENT_IDS.has(e.id))
      .map((e) => ({ ...e, tone: CATEGORY_TONE[e.category] ?? e.tone })),
  ];
}

const PlannerContext = createContext<PlannerContextValue | null>(null);

export function formatTimeHHMM(date: Date) {
  return date.toTimeString().slice(0, 5);
}

export function formatTimeHHMMSS(date: Date) {
  return date.toTimeString().slice(0, 8);
}

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PlannerState>(INITIAL_STATE);
  const [activeView, setActiveViewState] = useState<ViewId>("today");
  // Fixed deterministic initial timestamp for SSR hydration matching reference clock vibe, updates live client-side
  const [now, setNow] = useState<Date>(() => new Date(2026, 11, 26, 9, 54, 42));
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [closeDayOpen, setCloseDayOpen] = useState(false);
  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  // State, not a ref: saving must wait for the render that contains the loaded data,
  // otherwise Strict Mode's double effect run saves the seed over it in `next dev`.
  const [hydrated, setHydrated] = useState(false);

  // Hydrate from localStorage + URL hash
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setState((prev) => ({
          ...prev,
          ...parsed,
          calendarEvents: mergeCalendarEvents(parsed.calendarEvents),
        }));
      }
    } catch {
      // ignore storage errors
    }
    const readHash = () => {
      const h = window.location.hash.replace("#", "") as ViewId;
      if (VALID_VIEWS.includes(h)) setActiveViewState(h);
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    setHydrated(true);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

  // Persist to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state, hydrated]);

  // Live clock tick (real seconds incrementing from local time or reference time)
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Keyboard shortcuts (⌘K / Ctrl+K, N, Esc)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
        setQuickAddOpen(false);
      } else if (e.key === "Escape") {
        setQuickAddOpen(false);
        setCommandOpen(false);
        setCloseDayOpen(false);
        setNotesDrawerOpen(false);
        setSelectedBlockId(null);
      } else if (!inInput && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setQuickAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const showToast = useCallback((t: Omit<ToastItem, "id">) => {
    const id = String(Date.now() + Math.random());
    setToast({ ...t, id });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const setActiveView = useCallback((v: ViewId) => {
    setActiveViewState(v);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${v}`);
    }
  }, []);

  const addXp = useCallback((amount: number) => {
    setState((s) => {
      let nextXp = s.xp + amount;
      let nextLevel = s.level;
      while (nextXp >= 100) {
        nextXp -= 100;
        nextLevel += 1;
      }
      return { ...s, xp: nextXp, level: nextLevel };
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setState((s) => ({ ...s, theme: s.theme === "light" ? "dark" : "light" }));
  }, []);

  const setScene = useCallback((scene: SceneMode) => {
    setState((s) => ({ ...s, scene }));
  }, []);

  const cycleWeather = useCallback(() => {
    const order: WeatherMode[] = ["clear", "cloudy", "rain"];
    setState((s) => ({
      ...s,
      weather: order[(order.indexOf(s.weather) + 1) % order.length],
    }));
  }, []);

  const resetDemo = useCallback(() => {
    setState(INITIAL_STATE);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(`${STORAGE_KEY}_goal_details`);
    showToast({
      title: "Demo reset",
      subtitle: "Fresh Saturday ready to plan.",
      tone: "blue",
      icon: "sparkle",
    });
  }, [showToast]);

  const addWater = useCallback(
    (delta = 1) => {
      setState((s) => {
        const next = Math.max(0, Math.min(12, s.waterGlasses + delta));
        return {
          ...s,
          waterGlasses: next,
          waterLastTime: delta > 0 ? formatTimeHHMM(new Date()) : s.waterLastTime,
        };
      });
      if (delta > 0) {
        addXp(4);
        showToast({
          title: "Glass logged",
          subtitle: "Nice job staying hydrated.",
          tone: "sky",
          icon: "water",
        });
      }
    },
    [addXp, showToast]
  );

  const addSteps = useCallback(
    (delta: number) => {
      setState((s) => ({ ...s, steps: Math.max(0, s.steps + delta) }));
      showToast({
        title: "Steps synced",
        subtitle: `+${delta.toLocaleString()} steps from your walk`,
        tone: "green",
        icon: "steps",
      });
    },
    [showToast]
  );

  const toggleTask = useCallback(
    (id: string) => {
      setState((s) => ({
        ...s,
        tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
      }));
      addXp(10);
    },
    [addXp]
  );

  const toggleStarTask = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, starred: !t.starred } : t)),
    }));
  }, []);

  const toggleSubtask = useCallback((taskId: string, subId: string) => {
    setState((s) => ({
      ...s,
      tasks: s.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks?.map((st) =>
                st.id === subId ? { ...st, done: !st.done } : st
              ),
            }
          : t
      ),
    }));
  }, []);

  const addTask = useCallback(
    (title: string, category = "Work", duration = "15m") => {
      const clean = title.trim();
      if (!clean) return;
      setState((s) => ({
        ...s,
        tasks: [
          ...s.tasks,
          {
            id: `t-${Date.now()}`,
            title: clean,
            category,
            duration,
            done: false,
            starred: false,
          },
        ],
      }));
      showToast({
        title: "Task added",
        subtitle: clean,
        tone: "blue",
        icon: "check",
      });
    },
    [showToast]
  );

  const moveBlock = useCallback((id: string, newStartMin: number) => {
    const clamped = Math.max(6 * 60, Math.min(22 * 60, Math.round(newStartMin / 15) * 15));
    setState((s) => ({
      ...s,
      blocks: s.blocks.map((b) => (b.id === id ? { ...b, startMin: clamped } : b)),
    }));
  }, []);

  const updateBlock = useCallback(
    (id: string, patch: Partial<PlannerState["blocks"][number]>) => {
      setState((s) => ({
        ...s,
        blocks: s.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }));
    },
    []
  );

  const deleteBlock = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      blocks: s.blocks.filter((b) => b.id !== id),
    }));
  }, []);

  const addMilestone = useCallback((goalId: string, text: string) => {
    setState((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              milestones: [
                ...g.milestones,
                { id: `ms-${Date.now()}`, text, done: false },
              ],
            }
          : g
      ),
    }));
  }, []);

  const deleteMilestone = useCallback((goalId: string, milestoneId: string) => {
    setState((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              milestones: g.milestones.filter((m) => m.id !== milestoneId),
            }
          : g
      ),
    }));
  }, []);

  const updateBook = useCallback(
    (bookId: string, patch: Partial<PlannerState["books"][number]>) => {
      setState((s) => ({
        ...s,
        books: s.books.map((b) => (b.id === bookId ? { ...b, ...patch } : b)),
      }));
    },
    []
  );

  const toggleHabitDay = useCallback((habitId: string, dayIdx: number) => {
    setState((s) => ({
      ...s,
      habits: s.habits.map((h) => {
        if (h.id !== habitId) return h;
        const days = [...h.days];
        days[dayIdx] = !days[dayIdx];
        const doneToday = dayIdx === 5 ? days[5] : h.doneToday;
        return { ...h, days, doneToday, streak: Math.max(0, h.streak + (days[dayIdx] ? 1 : -1)) };
      }),
    }));
  }, []);

  const toggleHabitToday = useCallback(
    (habitId: string) => {
      toggleHabitDay(habitId, 5);
      addXp(8);
    },
    [addXp, toggleHabitDay]
  );

  const setMood = useCallback(
    (idx: number) => {
      setState((s) => ({ ...s, todayMood: idx }));
      const labels = ["Rough", "Low", "Okay", "Good", "Great"];
      showToast({
        title: `Mood: ${labels[idx]}`,
        subtitle: "Saved to your journal timeline.",
        tone: idx >= 3 ? "green" : idx === 2 ? "sun" : "coral",
        icon: "heart",
      });
    },
    [showToast]
  );

  const addNote = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setState((s) => ({
      ...s,
      notes: [
        ...s.notes,
        { id: `n-${Date.now()}`, time: formatTimeHHMM(new Date()), text: clean },
      ],
    }));
  }, []);

  const completeFocusSession = useCallback(() => {
    setState((s) => ({
      ...s,
      focusSessionsDone: Math.min(s.focusSessionsTotal, s.focusSessionsDone + 1),
      focusMinutesToday: s.focusMinutesToday + 25,
      gardenFlowers: s.gardenFlowers.map((c, idx) => (idx === 5 ? c + 1 : c)),
    }));
    addXp(18);
    showToast({
      title: "Focus session complete",
      subtitle: "Planted a flower in your focus garden.",
      tone: "green",
      icon: "sparkle",
    });
  }, [addXp, showToast]);

  const toggleExerciseSet = useCallback(
    (exId: string, setIdx: number) => {
      setState((s) => ({
        ...s,
        exercises: s.exercises.map((ex) => {
          if (ex.id !== exId) return ex;
          const sets = [...ex.sets];
          sets[setIdx] = !sets[setIdx];
          return { ...ex, sets };
        }),
      }));
      addXp(5);
    },
    [addXp]
  );

  const setSleepTimes = useCallback((bedMin: number, wakeMin: number) => {
    setState((s) => ({ ...s, sleepBedMin: bedMin, sleepWakeMin: wakeMin }));
  }, []);

  const incrementPlate = useCallback((key: keyof PlannerState["plate"]) => {
    const maxMap = { vegetables: 3, protein: 2, grains: 2, fruit: 2 };
    setState((s) => ({
      ...s,
      plate: {
        ...s.plate,
        [key]: s.plate[key] >= maxMap[key] ? 0 : s.plate[key] + 1,
      },
    }));
  }, []);

  const toggleGrocery = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      groceries: s.groceries.map((g) => (g.id === id ? { ...g, done: !g.done } : g)),
    }));
  }, []);

  const toggleMilestone = useCallback(
    (goalId: string, milestoneId: string) => {
      setState((s) => ({
        ...s,
        goals: s.goals.map((g) =>
          g.id === goalId
            ? {
                ...g,
                milestones: g.milestones.map((m) =>
                  m.id === milestoneId ? { ...m, done: !m.done } : m
                ),
              }
            : g
        ),
      }));
      addXp(15);
    },
    [addXp]
  );

  const selectGoal = useCallback((goalId: string) => {
    setState((s) => ({ ...s, selectedGoalId: goalId }));
  }, []);

  const addGoal = useCallback((title: string, tagline: string) => {
    const id = `goal-${Date.now()}`;
    setState((s) => ({
      ...s,
      selectedGoalId: id,
      goals: [
        ...s.goals,
        {
          id,
          shortTitle: title.slice(0, 14),
          title,
          tagline: tagline || "One step at a time",
          tone: "blue",
          milestones: [{ id: `ms-${Date.now()}`, text: "First small milestone", done: false }],
        },
      ],
    }));
  }, []);

  const addExpense = useCallback(
    (
      label: string,
      amount: number,
      category: PlannerState["expenses"][number]["category"]
    ) => {
      if (!label.trim() || !(amount > 0)) return;
      setState((s) => ({
        ...s,
        expenses: [
          {
            id: `e-${Date.now()}`,
            label: label.trim(),
            amount,
            category,
            time: formatTimeHHMM(new Date()),
          },
          ...s.expenses,
        ],
      }));
      showToast({
        title: `Logged $${amount.toFixed(2)}`,
        subtitle: `${label.trim()} · ${category}`,
        tone: "sun",
        icon: "check",
      });
    },
    [showToast]
  );

  const payBill = useCallback(
    (billId: string) => {
      setState((s) => ({
        ...s,
        bills: s.bills.map((b) => (b.id === billId ? { ...b, paid: !b.paid } : b)),
      }));
      addXp(10);
    },
    [addXp]
  );

  const depositJar = useCallback(
    (jarId: string, amount: number) => {
      setState((s) => ({
        ...s,
        savingsJars: s.savingsJars.map((j) =>
          j.id === jarId ? { ...j, saved: Math.min(j.target, j.saved + amount) } : j
        ),
      }));
      addXp(8);
    },
    [addXp]
  );

  const passTurnChore = useCallback(
    (choreId: string) => {
      setState((s) => {
        const order = s.family.map((m) => m.id);
        return {
          ...s,
          turnChores: s.turnChores.map((c) => {
            if (c.id !== choreId) return c;
            const nextIdx = (order.indexOf(c.nextId) + 1) % order.length;
            return { ...c, currentId: c.nextId, nextId: order[nextIdx] };
          }),
          family: s.family.map((m) => {
            const chore = s.turnChores.find((c) => c.id === choreId);
            if (chore && m.id === chore.currentId) {
              return { ...m, helpedCount: m.helpedCount + 1 };
            }
            return m;
          }),
        };
      });
      showToast({
        title: "Chore passed",
        subtitle: "One less job on the list.",
        tone: "coral",
        icon: "heart",
      });
    },
    [showToast]
  );

  const toggleBirthdayGift = useCallback((bdId: string, giftId: string) => {
    setState((s) => ({
      ...s,
      birthdays: s.birthdays.map((b) =>
        b.id === bdId
          ? {
              ...b,
              gifts: b.gifts.map((g) => (g.id === giftId ? { ...g, done: !g.done } : g)),
            }
          : b
      ),
    }));
  }, []);

  const toggleSharedListItem = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      sharedLists: s.sharedLists.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      ),
    }));
  }, []);

  const addSharedListItem = useCallback(
    (list: "chores" | "groceries", text: string, assigneeId: string) => {
      const clean = text.trim();
      if (!clean) return;
      setState((s) => ({
        ...s,
        sharedLists: [
          { id: `sl-${Date.now()}`, list, text: clean, assigneeId, done: false },
          ...s.sharedLists,
        ],
      }));
    },
    []
  );

  const waterPlant = useCallback(
    (plantId: string) => {
      setState((s) => ({
        ...s,
        plants: s.plants.map((p) =>
          p.id === plantId ? { ...p, daysUntilWater: p.everyDays } : p
        ),
      }));
      addXp(5);
      showToast({
        title: "Plant watered",
        subtitle: "Happy leaves all week.",
        tone: "green",
        icon: "water",
      });
    },
    [addXp, showToast]
  );

  const advancePlantsDays = useCallback((days: number) => {
    setState((s) => ({
      ...s,
      plants: s.plants.map((p) => ({ ...p, daysUntilWater: p.daysUntilWater - days })),
    }));
  }, []);

  const advanceContactsDays = useCallback((days: number) => {
    setState((s) => ({
      ...s,
      contacts: s.contacts.map((c) => ({ ...c, daysSince: c.daysSince + days })),
    }));
  }, []);

  const callContact = useCallback(
    (id: string) => {
      setState((s) => ({
        ...s,
        contacts: s.contacts.map((c) => (c.id === id ? { ...c, daysSince: 0 } : c)),
      }));
      showToast({
        title: "Caught up!",
        subtitle: "Timer reset to today.",
        tone: "green",
        icon: "heart",
      });
    },
    [showToast]
  );

  const updateBookPage = useCallback((bookId: string, page: number) => {
    setState((s) => ({
      ...s,
      books: s.books.map((b) =>
        b.id === bookId
          ? { ...b, currentPage: Math.max(0, Math.min(b.pages, page)) }
          : b
      ),
    }));
  }, []);

  const finishCurrentBook = useCallback(() => {
    setState((s) => {
      const current = s.books.find((b) => b.status === "reading");
      if (!current) return s;
      const nextId = s.bookQueueIds[0];
      return {
        ...s,
        books: s.books.map((b) => {
          if (b.id === current.id) return { ...b, status: "read", currentPage: b.pages };
          if (b.id === nextId) return { ...b, status: "reading", currentPage: 0 };
          return b;
        }),
        bookQueueIds: s.bookQueueIds.slice(1),
      };
    });
    addXp(30);
    showToast({
      title: "Book finished!",
      subtitle: "Added to your 2026 shelf.",
      tone: "violet",
      icon: "sparkle",
    });
  }, [addXp, showToast]);

  const startQueuedBook = useCallback((bookId: string) => {
    setState((s) => ({
      ...s,
      books: s.books.map((b) => {
        if (b.status === "reading") return { ...b, status: "want" };
        if (b.id === bookId) return { ...b, status: "reading" };
        return b;
      }),
      bookQueueIds: s.bookQueueIds.filter((id) => id !== bookId),
    }));
  }, []);

  const reorderBookQueue = useCallback((fromIdx: number, toIdx: number) => {
    setState((s) => {
      const next = [...s.bookQueueIds];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...s, bookQueueIds: next };
    });
  }, []);

  const answerFlashcard = useCallback((gotIt: boolean) => {
    setState((s) => ({
      ...s,
      flashcardIndex: (s.flashcardIndex + 1) % SPANISH_CARDS.length,
      spanishXp: s.spanishXp + (gotIt ? 10 : 2),
      spanishStreak: gotIt ? s.spanishStreak : s.spanishStreak,
    }));
  }, []);

  const saveGratitude = useCallback(
    (items: string[]) => {
      setState((s) => ({
        ...s,
        gratitude: items,
        gratitudeStreak: items.some((i) => i.trim())
          ? Math.max(1, s.gratitudeStreak)
          : s.gratitudeStreak,
      }));
      addXp(10);
      showToast({
        title: "Gratitude saved",
        subtitle: "Three good things kept for future you.",
        tone: "coral",
        icon: "heart",
      });
    },
    [addXp, showToast]
  );

  const addJournalEntry = useCallback(
    (
      title: string,
      body: string,
      mood: PlannerState["journalEntries"][number]["mood"],
      tags: string[]
    ) => {
      setState((s) => ({
        ...s,
        journalEntries: [
          {
            id: `je-${Date.now()}`,
            date: "26 Dec",
            title: title.trim() || "Untitled note",
            body: body.trim(),
            mood,
            tags,
          },
          ...s.journalEntries,
        ],
      }));
      addXp(12);
    },
    [addXp]
  );

  const plantGardenSeed = useCallback(() => {
    setState((s) => ({
      ...s,
      gardenFlowers: s.gardenFlowers.map((v, i) => (i === 5 ? v + 1 : v)),
    }));
    addXp(5);
  }, [addXp]);

  const addCalendarEvent = useCallback(
    (
      title: string,
      date: string,
      category: PlannerState["calendarEvents"][number]["category"],
      kind: "event" | "task",
      time?: string
    ) => {
      setState((s) => ({
        ...s,
        calendarEvents: [
          ...s.calendarEvents,
          {
            id: `ce-${Date.now()}`,
            date,
            title,
            category,
            tone: CATEGORY_TONE[category],
            kind,
            ...(time ? { time } : {}),
          },
        ],
      }));
      showToast({
        title: kind === "event" ? "Event added" : "Task scheduled",
        subtitle: `${title} · ${date}${time ? ` · ${time}` : ""}`,
        tone: CATEGORY_TONE[category],
        icon: "check",
      });
    },
    [showToast]
  );

  const moveCalendarEvent = useCallback((eventId: string, newDate: string) => {
    setState((s) => ({
      ...s,
      calendarEvents: s.calendarEvents.map((e) =>
        e.id === eventId ? { ...e, date: newDate } : e
      ),
    }));
  }, []);

  const toggleCalendarEvent = useCallback((eventId: string) => {
    setState((s) => ({
      ...s,
      calendarEvents: s.calendarEvents.map((e) =>
        e.id === eventId ? { ...e, done: !e.done } : e
      ),
    }));
  }, []);

  const scheduleUnscheduled = useCallback(
    (title: string, date: string) => {
      setState((s) => ({
        ...s,
        unscheduled: s.unscheduled.filter((u) => u !== title),
        calendarEvents: [
          ...s.calendarEvents,
          {
            id: `ce-${Date.now()}`,
            date,
            title,
            category: "Work",
            tone: "blue",
            kind: "task",
          },
        ],
      }));
      showToast({
        title: "Scheduled",
        subtitle: `${title} → ${date}`,
        tone: "blue",
        icon: "check",
      });
    },
    [showToast]
  );

  const parseQuickAdd = useCallback(
    (raw: string, mode = "Auto") => {
      const text = raw.trim();
      if (!text) return;
      const lower = text.toLowerCase();
      const priceMatch = text.match(/\$(\d+(?:\.\d{1,2})?)/);
      const waterMatch = lower.match(/(\d+)\s*glass/);
      const pagesMatch = lower.match(/(\d+)\s*page/);

      if (mode === "Note" || lower.startsWith("note:")) {
        addNote(text.replace(/^note:\s*/i, ""));
        showToast({ title: "Note saved", subtitle: "Added to Day notes.", tone: "violet", icon: "check" });
      } else if (mode === "Expense" || priceMatch) {
        const amt = priceMatch ? parseFloat(priceMatch[1]) : 10;
        const label = text.replace(/\$\d+(?:\.\d{1,2})?/, "").trim() || "Quick spend";
        addExpense(label, amt, "Food");
      } else if (mode === "Health" || waterMatch) {
        addWater(waterMatch ? parseInt(waterMatch[1], 10) : 1);
      } else if (mode === "Reading" || pagesMatch) {
        const pages = pagesMatch ? parseInt(pagesMatch[1], 10) : 10;
        const reading = state.books.find((b) => b.status === "reading");
        if (reading) updateBookPage(reading.id, reading.currentPage + pages);
        showToast({ title: `+${pages} pages logged`, subtitle: reading?.title || "Library", tone: "violet", icon: "sparkle" });
      } else if (mode === "Mood" || lower.startsWith("feeling ")) {
        if (lower.includes("great")) setMood(4);
        else if (lower.includes("good")) setMood(3);
        else if (lower.includes("okay")) setMood(2);
        else if (lower.includes("low")) setMood(1);
        else setMood(3);
      } else if (mode === "Goal") {
        addGoal(text, "Added via Quick add");
        showToast({ title: "Goal created", subtitle: text, tone: "blue", icon: "sparkle" });
      } else if (mode === "Event") {
        addCalendarEvent(text, "2026-12-26", "Me", "event");
      } else {
        addTask(text, "Work", "15m");
      }
      setQuickAddOpen(false);
    },
    [addCalendarEvent, addExpense, addGoal, addNote, addTask, addWater, setMood, showToast, state.books, updateBookPage]
  );

  return (
    <PlannerContext.Provider
      value={{
        state,
        activeView,
        setActiveView,
        now,
        toast,
        dismissToast: () => setToast(null),
        showToast,
        quickAddOpen,
        setQuickAddOpen,
        commandOpen,
        setCommandOpen,
        closeDayOpen,
        setCloseDayOpen,
        notesDrawerOpen,
        setNotesDrawerOpen,
        selectedBlockId,
        setSelectedBlockId,
        toggleTheme,
        setScene,
        cycleWeather,
        resetDemo,
        addXp,
        addWater,
        addSteps,
        toggleTask,
        toggleStarTask,
        toggleSubtask,
        addTask,
        moveBlock,
        updateBlock,
        deleteBlock,
        addMilestone,
        deleteMilestone,
        updateBook,
        toggleHabitDay,
        toggleHabitToday,
        setMood,
        addNote,
        completeFocusSession,
        toggleExerciseSet,
        setSleepTimes,
        incrementPlate,
        toggleGrocery,
        toggleMilestone,
        selectGoal,
        addGoal,
        addExpense,
        payBill,
        depositJar,
        passTurnChore,
        toggleBirthdayGift,
        toggleSharedListItem,
        addSharedListItem,
        waterPlant,
        advancePlantsDays,
        advanceContactsDays,
        callContact,
        updateBookPage,
        finishCurrentBook,
        startQueuedBook,
        reorderBookQueue,
        answerFlashcard,
        saveGratitude,
        addJournalEntry,
        plantGardenSeed,
        addCalendarEvent,
        moveCalendarEvent,
        toggleCalendarEvent,
        scheduleUnscheduled,
        parseQuickAdd,
      }}
    >
      {children}
    </PlannerContext.Provider>
  );
}

export function usePlanner() {
  const ctx = useContext(PlannerContext);
  if (!ctx) throw new Error("usePlanner must be used inside PlannerProvider");
  return ctx;
}
