"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useLayoutEffect,
  useState,
} from "react";
import * as add from "./add";
import { billDue } from "./bills";
import { formatMoney, keepBudget, resetBudget } from "./money";
import { keepDocs } from "./planner-docs";
import { turnTo, turnedBy } from "./library/pages";
import { subscribeClock } from "./clock";
import { createStore, useTracked } from "./tracked";
import { createWriter } from "./writer";
import { parseQuickAdd as readQuickAdd } from "./quickAdd";
import { themeWipe, type WipeOrigin } from "@/components/shared/themeWipe";
import { wasSignedIn, type CloudUser } from "./cloud/auth";
import {
  differenceOf,
  exportPlanner,
  importPlanner,
  ownerOf,
  readUserCopy,
  readUserPlanner,
  recordOf,
  saveUserState,
  withDifference,
  type SyncStatus,
} from "./cloud/sync";
import { cachedUserPlanner, useCloudSync, type Seat } from "./cloud/useCloudSync";
import { PENDING_KEY, STALE_MS } from "./books/db";
import { addBook as shelve, finishBook as closeBook, finishCurrent, removeBook, restoreBook, type NewBook } from "./books/model";
import { addDays, formatDayMonth, formatMonth, formatWeekday, toKey, weekdayIndex } from "./dates";
import {
  addGlasses,
  creditFocus,
  gainXp,
  saveGratitudeFor,
  setGoalExtras,
  settle,
  tickBill,
  tickMilestone,
  tickSet,
  tickTask,
  toggleHabit,
} from "./day";
import { browserEnv, createLead, markOf, type Edit, type Lead } from "./lead";
import { CATEGORY_TONE, saveItem as save, type Editing, type ItemEdit } from "./items";
import { plannerMode, showsDemo, type PlannerMode } from "./mode";
import { backUpBeforeReset, loadState, saveState, STORAGE_KEY } from "./persist";
import { removeEntry, removeEvent, removeOwn, removeTask, restoreItem, type OwnKind, type RemovedItem } from "./remove";
import { createInitialState, INITIAL_STATE } from "./seed";
import {
  addSticky as stick, changeSticky, keepSticky, removeSticky as unstick, restoreSticky, type StickyChange,
} from "./sticky";
import {
  GoalExtras,
  PlannerState,
  StickyItem,
  ToastItem,
  ViewId,
  WeatherMode,
  WeekPlanChip,
  WeeklyReview,
} from "./types";

export const newId = (prefix: string) =>
  // randomUUID is missing on plain-http addresses such as a LAN preview
  `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

const SAVE_FAILED = "Changes are not being saved. The browser would not store them.";
const SAVE_OFF = {
  newer: "Changes are not being saved. This data is from a newer version of Dayfold.",
  corrupt: "Changes are not being saved. The stored data is unreadable and could not be backed up.",
  unavailable: "Changes are not being saved. Browser storage is not available.",
  repaired: "Changes are not being saved. Some stored items were unreadable and could not be backed up.",
};

interface PlannerContextValue {
  state: PlannerState;
  activeView: ViewId;
  setActiveView: (v: ViewId) => void;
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
  /** The open form for adding or changing one item. */
  editing: Editing | null;
  setEditing: (e: Editing | null) => void;
  /** Saves a form and closes it. */
  saveItem: (edit: ItemEdit) => void;
  /** Deletes something of one's own, with Undo. */
  deleteOwn: (kind: OwnKind, id: string) => void;
  /**
   * Applies one pure change to the planner as it is now. The function gets the
   * current planner and returns the next one, or null to leave it alone. Pair it
   * with showToast for an Undo that is itself a change.
   */
  change: (fn: (state: PlannerState) => PlannerState | null) => void;
  /** Pass the click, so the new theme opens from there. */
  toggleTheme: (origin?: WipeOrigin) => void;
  cycleWeather: () => void;
  resetDemo: () => void;
  requestReset: () => void;
  resetOpen: boolean;
  cancelReset: () => void;
  notice: string | null;
  dismissNotice: () => void;
  todayKey: string;
  /** The saved planner has been read in, so `state` is no longer the demo placeholder */
  hydrated: boolean;
  /** "own" for a signed-in planner, "loading" while one is expected; see mode.ts. */
  mode: PlannerMode;
  /** The demo is on screen. Views read only this, never work it out themselves. */
  demo: boolean;
  setWeekPlan: (date: string, chips: WeekPlanChip[]) => void;
  moveWeekPlanChip: (chipId: string, toDate: string) => void;
  togglePacked: (id: string) => void;
  setPlannedMeals: (ids: string[]) => void;
  saveWeeklyReview: (weekStartKey: string, review: WeeklyReview) => void;
  saveGoalExtras: (goalId: string, extras: GoalExtras) => void;
  startFocusTimer: (taskId: string | null) => void;
  pauseFocusTimer: () => void;
  resetFocusTimer: (mode?: 25 | 50) => void;
  addXp: (amount: number) => void;
  addWater: (delta?: number) => void;
  addSteps: (delta: number) => void;
  toggleTask: (id: string) => void;
  toggleStarTask: (id: string) => void;
  toggleSubtask: (taskId: string, subId: string) => void;
  addTask: (title: string, category?: string, duration?: string, date?: string) => void;
  deleteTask: (id: string) => void;
  moveBlock: (id: string, newStartMin: number) => void;
  updateBlock: (id: string, patch: Partial<PlannerState["blocks"][number]>) => void;
  deleteBlock: (id: string) => void;
  addMilestone: (goalId: string, text: string) => void;
  renameGoal: (goalId: string, patch: { title?: string; tagline?: string }) => void;
  renameMilestone: (goalId: string, milestoneId: string, text: string) => void;
  deleteMilestone: (goalId: string, milestoneId: string) => void;
  updateBook: (bookId: string, patch: Partial<PlannerState["books"][number]>) => void;
  toggleHabitDay: (habitId: string, dayIdx: number) => void;
  toggleHabitToday: (habitId: string) => void;
  setMood: (idx: number) => void;
  addNote: (text: string) => void;
  addSticky: (text: string, kind: StickyItem["kind"]) => void;
  updateSticky: (id: string, change: StickyChange) => void;
  removeSticky: (id: string) => void;
  completeFocusSession: () => void;
  toggleExerciseSet: (exId: string, setIdx: number) => void;
  setSleepTimes: (bedMin: number, wakeMin: number) => void;
  incrementPlate: (key: keyof PlannerState["plate"]) => void;
  toggleGrocery: (text: string) => void;
  toggleMilestone: (goalId: string, milestoneId: string) => void;
  selectGoal: (goalId: string) => void;
  addGoal: (title: string, tagline: string) => void;
  addExpense: (
    label: string,
    amount: number,
    category: PlannerState["expenses"][number]["category"]
  ) => void;
  removeExpense: (id: string) => void;
  removeNote: (id: string) => void;
  removeSharedListItem: (id: string) => void;
  payBill: (billId: string) => void;
  depositJar: (jarId: string, amount: number) => void;
  passTurnChore: (choreId: string) => void;
  toggleBirthdayGift: (bdId: string, giftId: string) => void;
  addBirthdayGift: (bdId: string, text: string) => void;
  removeBirthdayGift: (bdId: string, giftId: string) => void;
  toggleSharedListItem: (id: string) => void;
  addSharedListItem: (list: "chores" | "groceries", text: string, assigneeId: string) => void;
  waterPlant: (plantId: string) => void;
  advancePlantsDays: (days: number) => void;
  advanceContactsDays: (days: number) => void;
  callContact: (id: string) => void;
  updateBookPage: (bookId: string, page: number) => void;
  finishCurrentBook: () => void;
  /** Whose planner is on screen: "guest" or a user id. Files are kept per owner. */
  owner: string;
  /** Writes the planner to storage at once, for a page that is closing. */
  saveNow: () => void;
  addBook: (input: Omit<NewBook, "id">) => void;
  finishBook: (bookId: string) => void;
  deleteBook: (bookId: string) => void;
  startQueuedBook: (bookId: string) => void;
  reorderBookQueue: (fromIdx: number, toIdx: number) => void;
  saveGratitude: (items: string[]) => void;
  addJournalEntry: (
    title: string,
    body: string,
    mood: PlannerState["journalEntries"][number]["mood"],
    tags: string[]
  ) => void;
  deleteJournalEntry: (id: string) => void;
  plantGardenSeed: () => void;
  addCalendarEvent: (
    title: string,
    date: string,
    category: PlannerState["calendarEvents"][number]["category"],
    kind: "event" | "task",
    time?: string,
    durationMin?: number
  ) => void;
  /** Does nothing for an event that mirrors a bill or a birthday. */
  deleteCalendarEvent: (eventId: string) => void;
  moveCalendarEvent: (eventId: string, newDate: string) => void;
  toggleCalendarEvent: (eventId: string) => void;
  scheduleUnscheduled: (title: string, date: string) => void;
  /** `keepOpen` leaves Quick add up, for the next entry. */
  parseQuickAdd: (text: string, mode?: string, keepOpen?: boolean) => void;
  account: CloudUser | null;
  /** First name to greet with; "" for a guest or when it is not known. */
  greetName: string;
  saveName: (name: string) => Promise<void>;
  syncStatus: SyncStatus;
  syncMessage: string | null;
  lastSyncedAt: number | null;
  pendingCount: number;
  /** When set, the UI asks what a new account should start with. */
  firstSignIn: { hasGuestChanges: boolean } | null;
  chooseFirstSignIn: (choice: "bring" | "fresh") => void;
  signIn: () => Promise<void>;
  signOut: (force?: boolean) => Promise<{ ok: boolean; pending: number }>;
  exportData: () => string;
  importData: (json: string) => { ok: boolean; error?: string };
}

const VALID_VIEWS: ViewId[] = [
  "today",
  "calendar",
  "plans",
  "health",
  "practice",
  "money",
  "family",
  "library",
  "journal",
  "settings",
];

const PlannerContext = createContext<ReturnType<typeof createStore<PlannerContextValue>> | null>(null);

export function formatTimeHHMM(date: Date) {
  return date.toTimeString().slice(0, 5);
}

export function formatTimeHHMMSS(date: Date) {
  return date.toTimeString().slice(0, 8);
}

/** A guest planner as another window stored it. */
const readGuest = (raw: string) =>
  loadState({ getItem: (k) => (k === STORAGE_KEY ? raw : null), setItem: () => {} }, toKey(new Date()));

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [state, setReactState] = useState<PlannerState>(INITIAL_STATE);
  /* Sync reads and writes the planner between renders, so the ref is updated at once */
  const stateRef = useRef<PlannerState>(INITIAL_STATE);
  /** Puts a planner on screen: loaded, swapped, or as sync left it. What the person does goes through `edit`. */
  const replace = useCallback((next: React.SetStateAction<PlannerState>) => {
    const value = typeof next === "function" ? next(stateRef.current) : next;
    if (value === stateRef.current) return;
    stateRef.current = value;
    setReactState(value);
  }, []);
  /** Which window saves and syncs the planner on screen; see lead.ts. Null before it is loaded. */
  const leadRef = useRef<Lead | null>(null);
  /** Every change to the planner. A function of the planner, for it may be made again on a newer one. */
  const edit = useCallback((change: Edit) => {
    if (leadRef.current) leadRef.current.edit(change);
    else replace(change);
  }, [replace]);
  /** Where the planner on screen is stored: the guest's, or the signed-in user's. */
  const keyRef = useRef(STORAGE_KEY);
  const [activeView, setActiveViewState] = useState<ViewId>("today");
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [closeDayOpen, setCloseDayOpen] = useState(false);
  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  // State, not a ref: saving must wait for the render that contains the loaded data,
  // otherwise Strict Mode's double effect run saves the seed over it in `next dev`.
  const [hydrated, setHydrated] = useState(false);
  /** Someone was signed in here. False on the server, then read with the loaded data. */
  const [signedInHint, setSignedInHint] = useState(false);
  const canSave = useRef(true);
  /** State that came from another window, which must not be written back. */
  const fromOtherTab = useRef<PlannerState | null>(null);
  /** What the planner on screen was before the edits that still wait for the lead. */
  const adopted = useRef<PlannerState | null>(null);
  const todayKey = state.currentDate;

  const showToast = useCallback((t: Omit<ToastItem, "id">) => {
    const id = String(Date.now() + Math.random());
    setToast({ ...t, id });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.action ? 10000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);

  /** Removes deleted PDFs that are old enough; see `purge`. */
  const sweep = useCallback(async (minAge: number, only?: { owner: string; hash: string }) => {
    try {
      if (!window.localStorage.getItem(PENDING_KEY)) return;
      const db = await import("./books/db");
      const hashes = new Set(stateRef.current.books.flatMap((b) => (b.fileHash ? [b.fileHash] : [])));
      const next = await db.purge(minAge, { owner: ownerOf(keyRef.current) ?? "guest", hashes }, only);
      if (next !== null) setTimeout(() => void sweep(minAge), next + 500);
    } catch {
      // files cannot be reached now: the next start tries again
    }
  }, []);

  /* One write per burst of edits; anything that could lose a pending one flushes first */
  const persist = useRef(() => {});
  const saved = useRef(false);
  persist.current = () => {
    const key = keyRef.current;
    const owner = ownerOf(key);
    saved.current = false;
    // Unreadable guest data is kept, and a signed-out account's copy is not brought back
    if (owner ? window.localStorage.getItem(key) === null : !canSave.current) return;
    saved.current = seat.write((mark) =>
      owner
        ? saveUserState(window.localStorage, owner, stateRef.current, mark)
        : saveState(window.localStorage, mark ? ({ mark, ...stateRef.current } as PlannerState) : stateRef.current, key),
    );
    if (saved.current) {
      setSaveError(null);
      setNoticeDismissed(false);
    } else if (seat.holds()) {
      setSaveError(SAVE_FAILED);
    }
  };
  const [writer] = useState(() => createWriter(() => persist.current()));

  /** Puts a planner another window stored, or handed over, on screen. `older`: by a Dayfold that knows no lead. False when it cannot be read. */
  const takeStored = useCallback((raw: string, older = !markOf(raw)) => {
    const key = keyRef.current;
    const owner = ownerOf(key);
    let theirs: PlannerState | null;
    if (owner) {
      // Together with what they have agreed with the server
      // An older Dayfold saved without the choices and the extras: this window's stay, with what the server told since
      const mine = older ? (leadRef.current?.holds() ? stateRef.current : (adopted.current ?? stateRef.current)) : undefined;
      theirs = readUserCopy(window.localStorage, owner, toKey(new Date()), raw, mine);
    } else {
      const loaded = readGuest(raw);
      if (loaded.problem === "newer") {
        canSave.current = false;
        setSaveError(SAVE_OFF.newer);
      }
      theirs = loaded.problem && loaded.problem !== "newer" && loaded.problem !== "repaired" ? null : loaded.state;
    }
    if (!theirs) return false;
    // A window still on an older Dayfold dropped the Sticky list or the budget: then it is written back
    // From before the edits that wait, or they would be made twice. The leading window has none
    const here = leadRef.current?.holds() ? stateRef.current : (adopted.current ?? stateRef.current);
    const next = older ? keepDocs(keepBudget(keepSticky(theirs, here), here), here) : theirs;
    if (next === theirs) fromOtherTab.current = theirs;
    adopted.current = next;
    replace(next);
    return true;
  }, [replace]);

  /** Moves the planner to today and credits a focus timer that has run out. Only the leading window does. */
  const settleNow = useCallback(() => {
    const at = new Date();
    const now = stateRef.current;
    const next = settle(now, at, toKey);
    if (next === now) return;
    const due = now.focusTimer.endsAt;
    if (due !== null && due <= at.getTime()) {
      showToast({
        title: "Focus session complete",
        subtitle: "Planted a flower in your focus garden.",
        tone: "green",
        icon: "sparkle",
      });
    }
    replace(next);
  }, [replace, showToast]);

  const [seat] = useState<Seat>(() => ({
    holds: () => leadRef.current?.holds() ?? true,
    take: () => leadRef.current?.take() ?? Promise.resolve(true),
    write: (put) => (leadRef.current ? leadRef.current.write(put) : put()),
    sending: () => leadRef.current?.sending(),
    settling: () => leadRef.current?.settling() ?? 0,
    onLead: () => {},
    onLost: () => {},
    leave() {
      seat.onLost();
      leadRef.current?.close();
      leadRef.current = null;
    },
    sit() {
      const key = keyRef.current;
      adopted.current = stateRef.current;
      const parse = (raw: string) => (ownerOf(key) ? readUserPlanner(raw, toKey(new Date())) : readGuest(raw).state);
      let lead: Lead;
      try {
        lead = createLead({
          key,
          env: browserEnv(),
          host: {
            apply: replace,
            save() {
              writer.schedule();
              writer.flush();
              return saved.current;
            },
            stop() {
              writer.cancel();
              seat.onLost();
            },
            record: (mark) => recordOf(window.localStorage, key, stateRef.current, mark),
            difference(raw, before, edits) {
              const stored = parse(raw);
              const from = stored && before.reduce((s, change) => change(s), stored);
              return from && differenceOf(from, edits.reduce((s, change) => change(s), from));
            },
            add: withDifference,
            adopt: takeStored,
            ready: settleNow,
            visible: () => document.visibilityState === "visible",
            start() {
              settleNow(); // a focus timer among the edits that waited may have run out since
              // Not stored yet, or by a Dayfold that did not say which window it was
              if (stateRef.current !== fromOtherTab.current || !markOf(window.localStorage.getItem(key))) writer.schedule();
              seat.onLead();
            },
          },
        });
      } catch {
        return; // no storage here: nothing is saved, and there is nothing to lead
      }
      leadRef.current = lead;
      // Not at once: in development React mounts twice, and the first of the two goes straight away
      setTimeout(() => void (document.visibilityState === "visible" ? lead.take() : lead.join()), 0);
    },
  }));

  // Hydrate from localStorage + URL hash
  useEffect(() => {
    const today = toKey(new Date());
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      // blocked by the browser
    }
    const cached = storage ? cachedUserPlanner(storage, today) : null;
    if (cached) keyRef.current = cached.key;
    const loaded = cached
      ? { state: cached.state, canSave: true, problem: null }
      : storage
      ? loadState(storage, today)
      : { state: createInitialState(today), canSave: false, problem: "unavailable" as const };
    canSave.current = loaded.canSave;
    if (!loaded.canSave) setSaveError(SAVE_OFF[loaded.problem ?? "unavailable"]);
    if ((loaded.problem === "corrupt" || loaded.problem === "repaired") && loaded.canSave) {
      showToast({
        title: loaded.problem === "corrupt" ? "Saved data was unreadable" : "Some saved items were unreadable",
        subtitle: "A copy was kept in this browser.",
        tone: "coral",
        icon: "heart",
      });
    }
    // The day as it is now, to look at: only the leading window settles it for good
    replace(settle(loaded.state, new Date(), toKey));
    if (storage) seat.sit();
    // Deleted PDFs whose page closed before their Undo time ran out
    void sweep(STALE_MS);

    const readHash = () => {
      const h = window.location.hash.replace("#", "") as ViewId;
      if (VALID_VIEWS.includes(h)) setActiveViewState(h);
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    // In the same render as `hydrated`, or the demo shows for one frame to someone signed in
    setSignedInHint(wasSignedIn());
    setHydrated(true);
    return () => {
      writer.flush();
      seat.leave();
      window.removeEventListener("hashchange", readHash);
    };
  }, [showToast, replace, seat, sweep, writer]);

  const leaving = useRef(false);
  const saveNow = useCallback(() => {
    writer.schedule();
    writer.flush();
    if (leaving.current) leadRef.current?.going(); // the last word of a page that is closing
  }, [writer]);

  useEffect(() => {
    if (!hydrated || state === fromOtherTab.current || !seat.holds()) return;
    writer.schedule();
  }, [state, hydrated, seat, writer]);

  // The window in use leads. One that goes saves first, and lets another go on
  useEffect(() => {
    const visible = () => document.visibilityState === "visible";
    const take = () => void leadRef.current?.take();
    const back = () => {
      leaving.current = false;
      void (visible() ? leadRef.current?.take() : leadRef.current?.join());
    };
    const onVisible = () => {
      if (visible()) return take();
      writer.flush();
      if (!leaving.current) leadRef.current?.hidden();
    };
    const onHide = () => {
      leaving.current = true;
      writer.flush();
      leadRef.current?.going();
    };
    const onShow = (e: PageTransitionEvent) => e.persisted && back();
    const freeze = () => leadRef.current?.freeze();
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("freeze", freeze);
    document.addEventListener("resume", back);
    window.addEventListener("focus", take);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("blur", writer.flush); // another tab or window may take over
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("freeze", freeze);
      document.removeEventListener("resume", back);
      window.removeEventListener("focus", take);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("blur", writer.flush);
    };
  }, [writer]);

  // Another window saved, or took the lead
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || (leadRef.current && !leadRef.current.heard(e.key, e.newValue))) return;
      if (e.key !== keyRef.current || e.newValue === null) return;
      // From a window that knows nothing of a lead. An edit made here a moment ago is the newer one: save it instead
      if (writer.pending()) return writer.flush();
      takeStored(e.newValue, true);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [takeStored, writer]);

  // Midnight rollover and focus timer completion. Neither redraws anything until something changes
  const { endsAt } = state.focusTimer;
  useEffect(() => {
    if (!hydrated) return;
    let again: ReturnType<typeof setTimeout> | undefined;
    const due = () => settle(stateRef.current, new Date(), toKey) !== stateRef.current;
    const check = () => {
      if (!due()) return;
      if (seat.holds()) return settleNow();
      // The leading window does it. This one only if none leads, or if that one does not seem to get to it
      void leadRef.current?.join();
      clearTimeout(again);
      again = setTimeout(() => {
        if (document.visibilityState === "visible" && due()) void leadRef.current?.take();
      }, 2000);
    };
    check();
    const unsubscribe = subscribeClock(60 * 1000, check);
    // The timer's own end, which also fires while the page is hidden
    const done = endsAt === null ? undefined : setTimeout(check, Math.max(0, endsAt - Date.now()));
    return () => {
      unsubscribe();
      clearTimeout(done);
      clearTimeout(again);
    };
  }, [hydrated, endsAt, seat, settleNow]);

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
        setResetOpen(false);
      } else if (!inInput && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setQuickAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const setActiveView = useCallback((v: ViewId) => {
    setActiveViewState(v);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${v}`);
    }
  }, []);

  const addXp = useCallback((amount: number) => {
    edit((s) => gainXp(s, amount));
  }, [edit]);

  const toggleTheme = useCallback((origin?: WipeOrigin) => {
    themeWipe(() => edit((s) => ({ ...s, theme: s.theme === "light" ? "dark" : "light" })), origin);
  }, [edit]);

  const cycleWeather = useCallback(() => {
    const order: WeatherMode[] = ["clear", "cloudy", "rain"];
    edit((s) => ({
      ...s,
      weather: order[(order.indexOf(s.weather) + 1) % order.length],
    }));
  }, [edit]);

  const requestReset = useCallback(() => {
    setQuickAddOpen(false);
    setCommandOpen(false);
    setResetOpen(true);
  }, []);
  const cancelReset = useCallback(() => setResetOpen(false), []);

  const onSwap = useCallback(() => {
    setToast(null); // an Undo from the other planner must not apply to this one
    setSelectedBlockId(null);
    setResetOpen(false);
    setCloseDayOpen(false);
  }, []);
  const notify = useCallback(
    (title: string, subtitle: string) => showToast({ title, subtitle, tone: "blue", icon: "sparkle" }),
    [showToast]
  );
  const { isGuest, ...cloud } = useCloudSync({
    hydrated,
    state,
    stateRef,
    setState: replace,
    keyRef,
    canSave,
    writer,
    seat,
    onSwap,
    notify,
  });

  // Signing in or out changes the stored hint: read it again before the screen is painted
  const { account, syncStatus } = cloud;
  const owner = ownerOf(keyRef.current) ?? "guest";
  useLayoutEffect(() => {
    if (hydrated) setSignedInHint(wasSignedIn());
  }, [hydrated, account, syncStatus, owner]);
  const mode = plannerMode({ owner, account, signedInHint, syncStatus });
  const demo = showsDemo(mode, state);

  const exportData = useCallback(() => exportPlanner(stateRef.current), []);
  const importData = useCallback(
    (json: string) => {
      // The backup goes with whoever's planner is on screen, signed in or not
      const result = importPlanner(json, window.localStorage, stateRef.current, ownerOf(keyRef.current));
      if (!result.ok) return result;
      writer.flush();
      onSwap();
      edit(() => result.state);
      // A book the backup brought back keeps its file (nothing else is removed here)
      void sweep(Infinity);
      return { ok: true };
    },
    [onSwap, edit, writer, sweep]
  );

  const resetDemo = useCallback(() => {
    setResetOpen(false);
    if (!isGuest) return; // it would overwrite the cloud
    writer.flush();
    const before = stateRef.current;
    let backedUp = false;
    try {
      backedUp = backUpBeforeReset(window.localStorage, before);
    } catch {
      // storage is blocked
    }
    // With saving off nothing stored can be lost, so the demo may still be reset
    if (!backedUp && canSave.current) {
      showToast({
        title: "Not reset",
        subtitle: "A backup copy could not be saved.",
        tone: "coral",
        icon: "heart",
      });
      return;
    }
    edit((s) => keepDocs(resetBudget(createInitialState(toKey(new Date())), s), s));
    try {
      // Half-written Journal text goes with the notes it belongs to
      for (const name of ["entry", "good"]) window.localStorage.removeItem(`${STORAGE_KEY}_draft_${name}`);
    } catch {
      // storage is blocked, so there is none
    }
    showToast({
      title: "Demo reset",
      subtitle: "A fresh day, ready to plan.",
      tone: "blue",
      icon: "sparkle",
      action: {
        label: "Undo",
        run: () => {
          edit(() => before);
          setToast(null);
        },
      },
    });
  }, [isGuest, edit, showToast, writer]);

  const addWater = useCallback(
    (delta = 1) => {
      const at = formatTimeHHMM(new Date());
      const before = stateRef.current;
      edit((s) => addGlasses(s, delta, at));
      if (delta <= 0) return;
      const full = stateRef.current === before;
      showToast({
        title: full ? "12 glasses already" : "Glass logged",
        subtitle: full ? "That is as many as a day counts." : "Nice job staying hydrated.",
        tone: "sky",
        icon: "water",
      });
    },
    [edit, showToast]
  );

  const addSteps = useCallback(
    (delta: number) => {
      edit((s) => ({ ...s, steps: Math.max(0, s.steps + delta) }));
      showToast({
        title: "Walk logged",
        subtitle: `+${delta.toLocaleString("en-US")} steps`,
        tone: "green",
        icon: "steps",
      });
    },
    [edit, showToast]
  );

  const toggleTask = useCallback(
    (id: string) => {
      edit((s) => tickTask(s, id));
    },
    [edit]
  );

  const toggleStarTask = useCallback((id: string) => {
    edit((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, starred: !t.starred } : t)),
    }));
  }, [edit]);

  const toggleSubtask = useCallback((taskId: string, subId: string) => {
    edit((s) => ({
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
  }, [edit]);

  const addTask = useCallback(
    (title: string, category = "Work", duration = add.DEFAULT_TASK_LENGTH, date?: string) => {
      const clean = title.trim();
      if (!clean) return;
      const id = newId("t");
      const later = date !== undefined && date > todayKey;
      edit((s) => add.addTask(s, { id, title: clean, category, duration, date }));
      showToast({
        title: "Task added",
        subtitle: later ? `${clean} · ${formatDayMonth(date)}` : clean,
        tone: "blue",
        icon: "check",
      });
    },
    [edit, showToast, todayKey]
  );

  /** Shows what was deleted, with an Undo. XP that was earned with it stays. */
  const deleteItem = useCallback(
    (title: string, remove: (s: PlannerState) => { state: PlannerState; removed: RemovedItem } | null) => {
      const result = remove(stateRef.current);
      if (!result) return;
      edit((s) => remove(s)?.state ?? s);
      showToast({
        title,
        subtitle: "title" in result.removed.item ? result.removed.item.title : result.removed.item.name,
        tone: "coral",
        icon: "heart",
        action: {
          label: "Undo",
          run: () => {
            edit((s) => restoreItem(s, result.removed));
            setToast(null);
          },
        },
      });
    },
    [edit, showToast]
  );

  const deleteTask = useCallback((id: string) => {
    deleteItem("Task deleted", (s) => removeTask(s, id));
  }, [deleteItem]);

  const deleteCalendarEvent = useCallback((eventId: string) => {
    const kind = stateRef.current.calendarEvents.find((e) => e.id === eventId)?.kind;
    deleteItem(kind === "task" ? "Task deleted" : "Event deleted", (s) => removeEvent(s, eventId));
  }, [deleteItem]);

  const deleteJournalEntry = useCallback((id: string) => {
    deleteItem("Entry deleted", (s) => removeEntry(s, id));
  }, [deleteItem]);

  const deleteOwn = useCallback((kind: OwnKind, id: string) => {
    const title = {
      bill: "Bill deleted", jar: "Savings jar deleted", birthday: "Birthday deleted", member: "Removed from the family",
      contact: "Contact deleted", plant: "Plant deleted", goal: "Goal deleted", exercise: "Exercise deleted",
    }[kind];
    deleteItem(title, (s) => removeOwn(s, kind, id));
  }, [deleteItem]);

  const change = useCallback(
    (fn: (state: PlannerState) => PlannerState | null) => edit((s) => fn(s) ?? s),
    [edit]
  );

  const saveItem = useCallback((item: ItemEdit) => {
    // Made again under another lead, it keeps the ids it has on screen
    const ids: string[] = [];
    const made = (s: PlannerState) => {
      let i = 0;
      return save(s, item, () => (ids[i++] ??= newId(item.kind)));
    };
    const next = made(stateRef.current);
    setEditing(null);
    if (next) edit((s) => made(s) ?? s);
    const v = item.values;
    showToast({
      title: next ? (item.id ? "Changes saved" : "Added") : "Not saved",
      subtitle: next ? ("title" in v ? v.title : "name" in v ? v.name : `${formatMoney(v.month)} a month, ${formatMoney(v.day)} a day`) : "It was deleted in another window or on another device.",
      tone: next ? "green" : "coral",
      icon: next ? "check" : "heart",
    });
  }, [edit, showToast]);

  const moveBlock = useCallback((id: string, newStartMin: number) => {
    const clamped = Math.max(6 * 60, Math.min(22 * 60, Math.round(newStartMin / 15) * 15));
    edit((s) => ({
      ...s,
      blocks: s.blocks.map((b) => (b.id === id ? { ...b, startMin: clamped } : b)),
    }));
  }, [edit]);

  const updateBlock = useCallback(
    (id: string, patch: Partial<PlannerState["blocks"][number]>) => {
      edit((s) => ({
        ...s,
        blocks: s.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }));
    },
    [edit]
  );

  const deleteBlock = useCallback((id: string) => {
    edit((s) => ({
      ...s,
      blocks: s.blocks.filter((b) => b.id !== id),
    }));
  }, [edit]);

  const addMilestone = useCallback((goalId: string, text: string) => {
    const id = newId("ms");
    edit((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              milestones: [
                ...g.milestones,
                { id, text, done: false },
              ],
            }
          : g
      ),
    }));
  }, [edit]);

  /** Typed into the goal's drawer. The short name on the mountain follows the title. */
  const renameGoal = useCallback((goalId: string, patch: { title?: string; tagline?: string }) => {
    edit((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              ...patch,
              ...(patch.title !== undefined && patch.title !== g.title && { shortTitle: patch.title.slice(0, 14) }),
            }
          : g
      ),
    }));
  }, [edit]);

  const renameMilestone = useCallback((goalId: string, milestoneId: string, text: string) => {
    edit((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId
          ? { ...g, milestones: g.milestones.map((m) => (m.id === milestoneId ? { ...m, text } : m)) }
          : g
      ),
    }));
  }, [edit]);

  const deleteMilestone = useCallback((goalId: string, milestoneId: string) => {
    edit((s) => ({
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
  }, [edit]);

  const updateBook = useCallback(
    (bookId: string, patch: Partial<PlannerState["books"][number]>) => {
      edit((s) => ({
        ...s,
        books: s.books.map((b) => (b.id === bookId ? { ...b, ...patch } : b)),
      }));
    },
    [edit]
  );

  const toggleHabitDay = useCallback((habitId: string, dayIdx: number) => {
    edit((s) => toggleHabit(s, habitId, dayIdx));
  }, [edit]);

  const toggleHabitToday = useCallback(
    (habitId: string) => {
      edit((s) => toggleHabit(s, habitId, weekdayIndex(s.currentDate)));
    },
    [edit]
  );

  const setMood = useCallback(
    (idx: number) => {
      edit((s) => ({ ...s, todayMood: idx }));
      const labels = ["Rough", "Low", "Okay", "Good", "Great"];
      showToast({
        title: `Mood: ${labels[idx]}`,
        subtitle: "Saved to your journal timeline.",
        tone: idx >= 3 ? "green" : idx === 2 ? "sun" : "coral",
        icon: "heart",
      });
    },
    [edit, showToast]
  );

  const addNote = useCallback((text: string) => {
    if (!text.trim()) return;
    const note = { id: newId("n"), time: formatTimeHHMM(new Date()), text };
    edit((s) => add.addNote(s, note));
  }, [edit]);

  const addSticky = useCallback((text: string, kind: StickyItem["kind"]) => {
    const id = newId("sk");
    edit((s) => stick(s, { id, text, kind }));
  }, [edit]);

  const updateSticky = useCallback((id: string, change: StickyChange) => {
    edit((s) => changeSticky(s, id, change));
  }, [edit]);

  const removeSticky = useCallback((id: string) => {
    const result = unstick(stateRef.current, id);
    if (!result) return;
    const back = newId("sk");
    edit((s) => unstick(s, id)?.state ?? s);
    showToast({
      title: "Sticky removed",
      subtitle: result.removed.item.text,
      tone: "coral",
      icon: "heart",
      action: {
        label: "Undo",
        run: () => {
          edit((s) => restoreSticky(s, result.removed, back));
          setToast(null);
        },
      },
    });
  }, [edit, showToast]);

  const completeFocusSession = useCallback(() => {
    edit((s) => creditFocus(s, 25));
    showToast({
      title: "Focus session complete",
      subtitle: "Planted a flower in your focus garden.",
      tone: "green",
      icon: "sparkle",
    });
  }, [edit, showToast]);

  const startFocusTimer = useCallback((taskId: string | null) => {
    const at = Date.now();
    edit((s) => {
      const t = s.focusTimer;
      if (t.endsAt !== null) return { ...s, focusTimer: { ...t, taskId } };
      const secondsLeft = t.secondsLeft > 0 ? t.secondsLeft : t.mode * 60;
      return { ...s, focusTimer: { ...t, taskId, secondsLeft, endsAt: at + secondsLeft * 1000 } };
    });
  }, [edit]);

  const pauseFocusTimer = useCallback(() => {
    const at = Date.now();
    edit((s) => {
      const t = s.focusTimer;
      // A timer that has already run out is left for the completion check
      if (t.endsAt === null || t.endsAt <= at) return s;
      const secondsLeft = Math.ceil((t.endsAt - at) / 1000);
      return { ...s, focusTimer: { ...t, secondsLeft, endsAt: null } };
    });
  }, [edit]);

  const resetFocusTimer = useCallback((mode?: 25 | 50) => {
    edit((s) => {
      const next = mode ?? s.focusTimer.mode;
      return { ...s, focusTimer: { ...s.focusTimer, mode: next, endsAt: null, secondsLeft: next * 60 } };
    });
  }, [edit]);

  const setWeekPlan = useCallback((date: string, chips: WeekPlanChip[]) => {
    edit((s) => ({ ...s, weekPlan: { ...s.weekPlan, [date]: chips } }));
  }, [edit]);

  const moveWeekPlanChip = useCallback((chipId: string, toDate: string) => {
    edit((s) => {
      const from = Object.keys(s.weekPlan).find((d) => s.weekPlan[d].some((c) => c.id === chipId));
      if (!from || from === toDate) return s;
      const chip = s.weekPlan[from].find((c) => c.id === chipId)!;
      return {
        ...s,
        weekPlan: {
          ...s.weekPlan,
          [from]: s.weekPlan[from].filter((c) => c.id !== chipId),
          [toDate]: [...(s.weekPlan[toDate] ?? []), chip],
        },
      };
    });
  }, [edit]);

  const togglePacked = useCallback((id: string) => {
    edit((s) => ({ ...s, packed: { ...s.packed, [id]: !s.packed[id] } }));
  }, [edit]);

  const setPlannedMeals = useCallback((ids: string[]) => {
    edit((s) => ({ ...s, plannedMeals: ids }));
  }, [edit]);

  const saveWeeklyReview = useCallback((weekStartKey: string, review: WeeklyReview) => {
    edit((s) => ({ ...s, weeklyReviews: { ...s.weeklyReviews, [weekStartKey]: review } }));
  }, [edit]);

  const saveGoalExtras = useCallback((goalId: string, extras: GoalExtras) => {
    edit((s) => setGoalExtras(s, goalId, extras));
  }, [edit]);

  const toggleExerciseSet = useCallback(
    (exId: string, setIdx: number) => {
      edit((s) => tickSet(s, exId, setIdx));
    },
    [edit]
  );

  const setSleepTimes = useCallback((bedMin: number, wakeMin: number) => {
    edit((s) => ({ ...s, sleepBedMin: bedMin, sleepWakeMin: wakeMin, sleepSetOn: s.currentDate }));
  }, [edit]);

  const incrementPlate = useCallback((key: keyof PlannerState["plate"]) => {
    const maxMap = { vegetables: 3, protein: 2, grains: 2, fruit: 2 };
    edit((s) => ({
      ...s,
      plate: {
        ...s.plate,
        [key]: s.plate[key] >= maxMap[key] ? 0 : s.plate[key] + 1,
      },
    }));
  }, [edit]);

  const toggleGrocery = useCallback((text: string) => {
    edit((s) => ({
      ...s,
      groceries: s.groceries.some((g) => g.text === text)
        ? s.groceries.map((g) => (g.text === text ? { ...g, done: !g.done } : g))
        : // Named after the ingredient, so two devices make the same item
          [...s.groceries, { id: `g-${text.toLowerCase().replace(/\W+/g, "-")}`, text, done: true }],
    }));
  }, [edit]);

  const toggleMilestone = useCallback(
    (goalId: string, milestoneId: string) => {
      edit((s) => tickMilestone(s, goalId, milestoneId));
    },
    [edit]
  );

  const selectGoal = useCallback((goalId: string) => {
    edit((s) => ({ ...s, selectedGoalId: goalId }));
  }, [edit]);

  const addGoal = useCallback((title: string, tagline: string) => {
    const id = newId("goal");
    const milestoneId = newId("ms");
    edit((s) => add.addGoal(s, { id, milestoneId, title, tagline }));
  }, [edit]);

  const addExpense = useCallback(
    (
      label: string,
      amount: number,
      category: PlannerState["expenses"][number]["category"]
    ) => {
      if (!label.trim() || !(amount > 0)) return;
      const expense = {
        id: newId("e"),
        label,
        amount,
        category,
        time: formatTimeHHMM(new Date()),
      };
      edit((s) => add.addExpense(s, expense));
      showToast({
        title: `Logged ${formatMoney(amount, { fixed: true })}`,
        subtitle: `${label.trim()} · ${category}`,
        tone: "sun",
        icon: "check",
      });
    },
    [edit, showToast]
  );

  /** Takes one item off a list, with Undo putting it back where it was. */
  const removeFrom = useCallback(
    (list: "expenses" | "notes" | "sharedLists", id: string, title: string, about: (item: { label?: string; text?: string }) => string) => {
      const items = stateRef.current[list] as { id: string; label?: string; text?: string }[];
      const at = items.findIndex((x) => x.id === id);
      if (at < 0) return;
      const gone = items[at];
      const day = stateRef.current.currentDate;
      edit((s) => ({ ...s, [list]: (s[list] as { id: string }[]).filter((x) => x.id !== id) }));
      showToast({
        title,
        subtitle: about(gone),
        tone: "coral",
        icon: "heart",
        action: {
          label: "Undo",
          run: () => {
            edit((s) => {
              const now = s[list] as { id: string }[];
              // After midnight today's receipts and notes are another day's
              if (now.some((x) => x.id === id) || (list !== "sharedLists" && s.currentDate !== day)) return s;
              return { ...s, [list]: [...now.slice(0, at), gone, ...now.slice(at)] };
            });
            setToast(null);
          },
        },
      });
    },
    [edit, showToast]
  );
  const removeExpense = useCallback(
    (id: string) => removeFrom("expenses", id, "Receipt deleted", (x) => x.label ?? ""),
    [removeFrom]
  );
  const removeNote = useCallback(
    (id: string) => removeFrom("notes", id, "Note deleted", (x) => x.text ?? ""),
    [removeFrom]
  );
  const removeSharedListItem = useCallback(
    (id: string) => removeFrom("sharedLists", id, "Item deleted", (x) => x.text ?? ""),
    [removeFrom]
  );

  const payBill = useCallback(
    (billId: string) => {
      const find = (s: PlannerState) => s.bills.find((b) => b.id === billId);
      const before = find(stateRef.current);
      edit((s) => tickBill(s, billId));
      const after = find(stateRef.current);
      if (!before || !after || before.paid || after.paid) return;
      // Paid late, this month's is still to pay: its button marks that one, and cannot take this one back
      showToast({
        title: `${after.name} paid for ${formatMonth(`${after.paidMonth}-01`)}`,
        subtitle: `The next one: ${billDue(after, stateRef.current.currentDate).label.toLowerCase()}`,
        tone: "sun",
        icon: "check",
        action: {
          label: "Undo",
          run: () => {
            edit((s) =>
              find(s)?.paidMonth === after.paidMonth
                ? gainXp({ ...s, bills: s.bills.map((b) => (b.id === billId ? before : b)) }, -10)
                : s
            );
            setToast(null);
          },
        },
      });
    },
    [edit, showToast]
  );

  const depositJar = useCallback(
    (jarId: string, amount: number) => {
      edit((s) => ({
        ...s,
        savingsJars: s.savingsJars.map((j) =>
          // Whole paise, so sums like 0.1 + 0.2 never reach the screen
          j.id === jarId ? { ...j, saved: Math.min(j.target, Math.round((j.saved + amount) * 100) / 100) } : j
        ),
      }));
      addXp(8);
    },
    [edit, addXp]
  );

  const passTurnChore = useCallback(
    (choreId: string) => {
      edit((s) => {
        const order = s.family.map((m) => m.id);
        // Someone no longer in the family: their turn is the owner's, as Family shows it
        const who = (id: string) => (order.includes(id) ? id : order[0]);
        return {
          ...s,
          turnChores: s.turnChores.map((c) => {
            if (c.id !== choreId) return c;
            const next = who(c.nextId);
            return { ...c, currentId: next, nextId: order[(order.indexOf(next) + 1) % order.length] };
          }),
          family: s.family.map((m) => {
            const chore = s.turnChores.find((c) => c.id === choreId);
            if (chore && m.id === who(chore.currentId)) {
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
    [edit, showToast]
  );

  const toggleBirthdayGift = useCallback((bdId: string, giftId: string) => {
    edit((s) => ({
      ...s,
      birthdays: s.birthdays.map((b) =>
        b.id === bdId
          ? {
              ...b,
              gifts: b.gifts.map((g) =>
                g.id === giftId
                  ? { ...g, done: !g.done, doneFor: g.done ? 0 : Number(addDays(s.currentDate, b.daysLeft).slice(0, 4)) }
                  : g
              ),
            }
          : b
      ),
    }));
  }, [edit]);

  const addBirthdayGift = useCallback((bdId: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const id = newId("gf");
    edit((s) => ({
      ...s,
      birthdays: s.birthdays.map((b) => (b.id === bdId ? { ...b, gifts: [...b.gifts, { id, text: clean, done: false }] } : b)),
    }));
  }, [edit]);

  const removeBirthdayGift = useCallback(
    (bdId: string, giftId: string) => {
      const gifts = stateRef.current.birthdays.find((b) => b.id === bdId)?.gifts ?? [];
      const at = gifts.findIndex((g) => g.id === giftId);
      if (at < 0) return;
      const gone = gifts[at];
      const change = (next: (list: typeof gifts) => typeof gifts) =>
        edit((s) => ({
          ...s,
          birthdays: s.birthdays.map((b) => (b.id === bdId ? { ...b, gifts: next(b.gifts) } : b)),
        }));
      change((list) => list.filter((g) => g.id !== giftId));
      showToast({
        title: "Gift idea deleted",
        subtitle: gone.text,
        tone: "coral",
        icon: "heart",
        action: {
          label: "Undo",
          run: () => {
            change((list) => (list.some((g) => g.id === giftId) ? list : [...list.slice(0, at), gone, ...list.slice(at)]));
            setToast(null);
          },
        },
      });
    },
    [edit, showToast]
  );

  const toggleSharedListItem = useCallback((id: string) => {
    edit((s) => ({
      ...s,
      sharedLists: s.sharedLists.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      ),
    }));
  }, [edit]);

  const addSharedListItem = useCallback(
    (list: "chores" | "groceries", text: string, assigneeId: string) => {
      const clean = text.trim();
      if (!clean) return;
      const id = newId("sl");
      edit((s) => ({
        ...s,
        sharedLists: [
          { id, list, text: clean, assigneeId, done: false },
          ...s.sharedLists,
        ],
      }));
    },
    [edit]
  );

  const waterPlant = useCallback(
    (plantId: string) => {
      edit((s) => ({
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
    [edit, addXp, showToast]
  );

  const advancePlantsDays = useCallback((days: number) => {
    edit((s) => ({
      ...s,
      plants: s.plants.map((p) => ({ ...p, daysUntilWater: p.daysUntilWater - days })),
    }));
  }, [edit]);

  const advanceContactsDays = useCallback((days: number) => {
    edit((s) => ({
      ...s,
      contacts: s.contacts.map((c) => ({ ...c, daysSince: c.daysSince + days })),
    }));
  }, [edit]);

  const callContact = useCallback(
    (id: string) => {
      edit((s) => ({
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
    [edit, showToast]
  );

  const updateBookPage = useCallback((bookId: string, page: number) => {
    edit((s) => add.setBookPage(s, bookId, page));
  }, [edit]);

  const addBook = useCallback((input: Omit<NewBook, "id">) => {
    const id = newId("bk");
    edit((s) => shelve(s, { ...input, id }));
  }, [edit]);

  const finishBook = useCallback((bookId: string) => {
    edit((s) => closeBook(s, bookId));
    addXp(30);
    showToast({ title: "Book finished!", subtitle: `Added to your ${todayKey.slice(0, 4)} shelf.`, tone: "violet", icon: "sparkle" });
  }, [edit, addXp, showToast, todayKey]);

  const deleteBook = useCallback((bookId: string) => {
    const result = removeBook(stateRef.current, bookId);
    if (!result) return;
    edit((s) => removeBook(s, bookId)?.state ?? s);
    const { book } = result.removed;
    const owner = ownerOf(keyRef.current) ?? "guest";
    // A file another book still uses stays
    const hash = result.state.books.some((b) => b.fileHash === book.fileHash) ? undefined : book.fileHash;
    const files = hash ? import("./books/db") : undefined;
    let undone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const marked = files?.then(async (db) => {
      await db.markRemoved(owner, hash!);
      // The file goes once Undo is no longer offered, unless a book uses it again by then
      if (!undone) timer = setTimeout(() => void sweep(db.UNDO_MS, { owner, hash: hash! }), db.UNDO_MS + 500);
    }).catch(() => {});
    showToast({
      title: "Book deleted",
      subtitle: book.title,
      tone: "coral",
      icon: "heart",
      action: {
        label: "Undo",
        run: () => {
          undone = true;
          clearTimeout(timer);
          edit((s) => restoreBook(s, result.removed));
          void marked?.then(() => files!.then((db) => db.unmarkRemoved(owner, hash!))).catch(() => {});
          setToast(null);
        },
      },
    });
  }, [edit, showToast, sweep]);

  const finishCurrentBook = useCallback(() => {
    edit(finishCurrent);
    addXp(30);
    showToast({
      title: "Book finished!",
      subtitle: `Added to your ${todayKey.slice(0, 4)} shelf.`,
      tone: "violet",
      icon: "sparkle",
    });
  }, [edit, addXp, showToast, todayKey]);

  const startQueuedBook = useCallback((bookId: string) => {
    edit((s) => ({
      ...s,
      books: s.books.map((b) => {
        if (b.status === "reading") return { ...b, status: "want" };
        if (b.id === bookId) return { ...b, status: "reading" };
        return b;
      }),
      bookQueueIds: s.bookQueueIds.filter((id) => id !== bookId),
    }));
  }, [edit]);

  const reorderBookQueue = useCallback((fromIdx: number, toIdx: number) => {
    edit((s) => {
      const next = [...s.bookQueueIds];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...s, bookQueueIds: next };
    });
  }, [edit]);

  const saveGratitude = useCallback(
    (items: string[]) => {
      edit((s) => saveGratitudeFor(s, items));
      addXp(10);
      showToast({
        title: "Gratitude saved",
        subtitle: "Three good things kept for future you.",
        tone: "coral",
        icon: "heart",
      });
    },
    [edit, addXp, showToast]
  );

  const addJournalEntry = useCallback(
    (
      title: string,
      body: string,
      mood: PlannerState["journalEntries"][number]["mood"],
      tags: string[]
    ) => {
      const id = newId("je");
      edit((s) => ({
        ...s,
        journalEntries: [
          {
            id,
            date: formatDayMonth(s.currentDate),
            dateKey: s.currentDate,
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
    [edit, addXp]
  );

  const plantGardenSeed = useCallback(() => {
    edit((s) => ({
      ...s,
      gardenFlowers: s.gardenFlowers.map((v, i) => (i === weekdayIndex(s.currentDate) ? v + 1 : v)),
    }));
    addXp(5);
  }, [edit, addXp]);

  const addCalendarEvent = useCallback(
    (
      title: string,
      date: string,
      category: PlannerState["calendarEvents"][number]["category"],
      kind: "event" | "task",
      time?: string,
      durationMin?: number
    ) => {
      const id = newId("ce");
      edit((s) => add.addEvent(s, { id, title, date, category, kind, time, durationMin }));
      showToast({
        title: kind === "event" ? "Event added" : "Task scheduled",
        subtitle: `${title} · ${formatWeekday(date).slice(0, 3)} ${formatDayMonth(date)}${time ? ` · ${time}` : ""}`,
        tone: CATEGORY_TONE[category],
        icon: "check",
      });
    },
    [edit, showToast]
  );

  const moveCalendarEvent = useCallback((eventId: string, newDate: string) => {
    edit((s) => ({
      ...s,
      calendarEvents: s.calendarEvents.map((e) =>
        e.id === eventId ? { ...e, date: newDate } : e
      ),
    }));
  }, [edit]);

  const toggleCalendarEvent = useCallback((eventId: string) => {
    edit((s) => ({
      ...s,
      calendarEvents: s.calendarEvents.map((e) =>
        e.id === eventId ? { ...e, done: !e.done } : e
      ),
    }));
  }, [edit]);

  const scheduleUnscheduled = useCallback(
    (title: string, date: string) => {
      const id = newId("ce");
      edit((s) => ({
        ...s,
        unscheduled: s.unscheduled.filter((u) => u !== title),
        calendarEvents: [
          ...s.calendarEvents,
          {
            id,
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
        subtitle: `${title} → ${formatWeekday(date).slice(0, 3)} ${formatDayMonth(date)}`,
        tone: "blue",
        icon: "check",
      });
    },
    [edit, showToast]
  );

  const parseQuickAdd = useCallback(
    (raw: string, mode = "Auto", keepOpen = false) => {
      const at = new Date();
      const r = readQuickAdd(raw, mode, todayKey, at.getHours() * 60 + at.getMinutes());
      switch (r.kind) {
        case "needs-input":
          // The window stays open
          showToast({ title: "Not added yet", subtitle: r.message, tone: "sun", icon: "sparkle" });
          return;
        case "task":
          addTask(r.title, "Work", r.duration ?? add.DEFAULT_TASK_LENGTH, r.date);
          break;
        case "event":
          addCalendarEvent(r.title, r.date, "Me", "event", r.time, r.durationMin);
          break;
        case "expense":
          addExpense(r.label, r.amount, r.category);
          break;
        case "water":
          addWater(r.glasses);
          break;
        case "reading": {
          const book = stateRef.current.books.find((b) => b.status === "reading");
          // Only the pages really turned: a book near its end takes fewer, and one at its end none
          const turned = book && turnedBy(stateRef.current, book.id, book.currentPage + r.pages);
          // Through the Library's own page turn, so the pages count in the day's reading
          edit((s) => {
            const reading = s.books.find((b) => b.status === "reading");
            return reading ? turnTo(s, reading.id, reading.currentPage + r.pages) : s;
          });
          showToast(
            !book
              ? { title: "Nothing logged", subtitle: "Start a book in the Library first.", tone: "coral", icon: "heart" }
              : turned
                ? { title: `+${turned.to - turned.from} pages logged`, subtitle: book.title, tone: "violet", icon: "sparkle" }
                : { title: "Nothing logged", subtitle: `${book.title} is already on its last page.`, tone: "coral", icon: "heart" }
          );
          break;
        }
        case "mood":
          setMood(r.mood);
          break;
        case "goal":
          addGoal(r.title, "Added via Quick add");
          showToast({ title: "Goal created", subtitle: r.title, tone: "blue", icon: "sparkle" });
          break;
        case "note":
          addNote(r.text);
          showToast({ title: "Note saved", subtitle: "Added to Day notes.", tone: "violet", icon: "check" });
          break;
      }
      if (!keepOpen) setQuickAddOpen(false);
    },
    [addCalendarEvent, addExpense, addGoal, addNote, addTask, addWater, setMood, edit, showToast, todayKey]
  );

  const dismissToast = useCallback(() => setToast(null), []);
  const dismissNotice = useCallback(() => setNoticeDismissed(true), []);

  const value: PlannerContextValue = {
    state,
    activeView,
    setActiveView,
    toast,
    dismissToast,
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
    cycleWeather,
    resetDemo,
    requestReset,
    resetOpen,
    cancelReset,
    notice: noticeDismissed ? null : saveError,
    dismissNotice,
    todayKey,
    hydrated,
    mode,
    demo,
    setWeekPlan,
    moveWeekPlanChip,
    togglePacked,
    setPlannedMeals,
    saveWeeklyReview,
    saveGoalExtras,
    startFocusTimer,
    pauseFocusTimer,
    resetFocusTimer,
    addXp,
    addWater,
    addSteps,
    toggleTask,
    toggleStarTask,
    toggleSubtask,
    addTask,
    deleteTask,
    editing,
    setEditing,
    saveItem,
    deleteOwn,
    change,
    moveBlock,
    updateBlock,
    deleteBlock,
    addMilestone,
    renameGoal,
    renameMilestone,
    deleteMilestone,
    updateBook,
    toggleHabitDay,
    toggleHabitToday,
    setMood,
    addNote,
    addSticky,
    updateSticky,
    removeSticky,
    completeFocusSession,
    toggleExerciseSet,
    setSleepTimes,
    incrementPlate,
    toggleGrocery,
    toggleMilestone,
    selectGoal,
    addGoal,
    addExpense,
    removeExpense,
    removeNote,
    removeSharedListItem,
    payBill,
    depositJar,
    passTurnChore,
    toggleBirthdayGift,
    addBirthdayGift,
    removeBirthdayGift,
    toggleSharedListItem,
    addSharedListItem,
    waterPlant,
    advancePlantsDays,
    advanceContactsDays,
    callContact,
    updateBookPage,
    finishCurrentBook,
    owner,
    saveNow,
    addBook,
    finishBook,
    deleteBook,
    startQueuedBook,
    reorderBookQueue,
    saveGratitude,
    addJournalEntry,
    deleteJournalEntry,
    plantGardenSeed,
    addCalendarEvent,
    deleteCalendarEvent,
    moveCalendarEvent,
    toggleCalendarEvent,
    scheduleUnscheduled,
    parseQuickAdd,
    ...cloud,
    exportData,
    importData,
  };
  const [store] = useState(() => createStore(value));
  useLayoutEffect(() => store.set(value));

  return <PlannerContext.Provider value={store}>{children}</PlannerContext.Provider>;
}

/** Re-renders the caller only when something it reads here changes. */
export function usePlanner() {
  const store = useContext(PlannerContext);
  if (!store) throw new Error("usePlanner must be used inside PlannerProvider");
  return useTracked(store);
}
