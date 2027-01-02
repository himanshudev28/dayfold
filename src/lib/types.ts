import type { KeptDoc } from "./prefs";

export type ViewId =
  | "today"
  | "calendar"
  | "plans"
  | "health"
  | "practice"
  | "money"
  | "family"
  | "library"
  | "journal"
  | "settings";

export type ThemeMode = "light" | "dark";
export type SceneMode = "dawn" | "day" | "dusk" | "night";
export type WeatherMode = "clear" | "cloudy" | "rain";
export type ToneKey =
  | "blue"
  | "violet"
  | "coral"
  | "green"
  | "sky"
  | "sun"
  | "pink"
  | "ink";

export interface ScheduleBlock {
  id: string;
  title: string;
  startMin: number; // minutes from 00:00
  durationMin: number;
  subtitle: string;
  tone: ToneKey;
  category: "Work" | "Me" | "Family" | "Health" | "Money" | "Trips";
  done?: boolean;
  subtasksDone?: number;
  subtasksTotal?: number;
  location?: string;
  notes?: string;
  checklist?: { id: string; text: string; done: boolean }[];
}

export interface TaskItem {
  id: string;
  title: string;
  category: string;
  duration: string;
  done: boolean;
  starred: boolean;
  subtasks?: { id: string; text: string; done: boolean }[];
  note?: string;
  date?: string; // YYYY-MM-DD
}

export interface HabitItem {
  id: string;
  name: string;
  target: string;
  icon: "water" | "read" | "move" | "breathe" | "journal" | "sleep";
  tone: ToneKey;
  streak: number;
  days: boolean[]; // 7 days Mon-Sun
  doneToday: boolean;
  isNew?: boolean;
  /** The streak as last changed by the user: `n` days, the latest being `on`. */
  run?: Run;
}

export interface Run {
  n: number;
  on: string; // YYYY-MM-DD
}

export interface QuickNote {
  id: string;
  time: string;
  text: string;
}

/** A note or a to-do that stays until it is removed, whatever the day. */
export interface StickyItem {
  id: string;
  text: string;
  kind: "note" | "todo";
  done: boolean; // only a to-do shows it
}

export interface AttentionItem {
  id: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  doneLabel: string;
  href: ViewId;
  tone: ToneKey;
  kind: "plant" | "bill" | "chore" | "birthday";
  refId?: string;
  done: boolean;
}

export interface GoalMilestone {
  id: string;
  text: string;
  done: boolean;
}

export interface GoalItem {
  id: string;
  shortTitle: string;
  title: string;
  tagline: string;
  tone: ToneKey;
  milestones: GoalMilestone[];
  /** The savings jar this goal is paid into. */
  jarId?: string;
}

export interface TripItem {
  id: string;
  title: string;
  dates: string;
  daysAway: number;
  location: string;
  tone: ToneKey;
  packing: { id: string; text: string; done: boolean }[];
  budget: number;
  saved: number;
  nights?: number;
  /** One of TRIP_PICTURES; see pictureOf in plans/trips.ts. */
  picture?: string;
}

export interface CalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  time?: string;
  title: string;
  category: "Work" | "Me" | "Family" | "Health" | "Money" | "Trips";
  tone: ToneKey;
  kind: "event" | "bill" | "task" | "birthday" | "trip";
  done?: boolean;
  weekly?: boolean;
  /** Length of an event with a time; an hour when absent. */
  durationMin?: number;
  billId?: string; // when set, "done" mirrors that bill's paid state
}

export interface WorkoutExercise {
  id: string;
  name: string;
  detail: string;
  muscles: string[];
  sets: boolean[];
  tone: ToneKey;
  /** Rest after each set, chosen on the Practice page. */
  restSec?: number;
}

export interface ExpenseItem {
  id: string;
  label: string;
  amount: number;
  category: "Food" | "Transport" | "Fun" | "Home" | "Health" | "Shopping";
  time: string;
}

export interface BillItem {
  id: string;
  name: string;
  initial: string;
  dueLabel: string;
  dueDay: number;
  amount: number;
  paid: boolean;
  tone: ToneKey;
  isSub?: boolean;
  /** Changed by the user: a demo bill is then drawn as it is stored. */
  edited?: boolean;
  /** "YYYY-MM" of the last month it was paid for. */
  paidMonth?: string;
  /** Due dates before this day are not counted as overdue. */
  since?: string; // YYYY-MM-DD
}

export interface SavingsJar {
  id: string;
  name: string;
  subtitle: string;
  saved: number;
  target: number;
  monthly: number;
  tone: ToneKey;
  presets: number[];
}

export interface FamilyMember {
  id: string;
  name: string;
  role: string;
  /** A picture, or "" to show the first letter of the name. */
  avatar: string;
  tone: ToneKey;
  helpedCount: number;
  /** Changed in its form, so the name is one somebody chose. */
  edited?: boolean;
  /** The Monday (YYYY-MM-DD) of the week `weekHelped` counts. */
  weekStart?: string;
  /** Times helped in that week. */
  weekHelped?: number;
}

export interface TurnChore {
  id: string;
  name: string;
  icon: "car" | "pan" | "dishes" | "trash";
  currentId: string;
  nextId: string;
}

export interface BirthdayItem {
  id: string;
  name: string;
  dateLabel: string;
  turns: number;
  /** The year is not known, so `turns` is not shown. */
  ageUnknown?: boolean;
  /** Born on 29 Feb, which is 1 Mar in a common year. */
  leapDay?: boolean;
  daysLeft: number;
  tone: ToneKey;
  /** `doneFor` is the year of the birthday a ticked gift was for. */
  gifts: { id: string; text: string; done: boolean; doneFor?: number }[];
}

export interface SharedListItem {
  id: string;
  list: "chores" | "groceries";
  text: string;
  assigneeId: string;
  done: boolean;
}

export interface ContactBubble {
  id: string;
  name: string;
  daysSince: number;
  tone: ToneKey;
  /** How often a call is due, in days. */
  everyDays?: number;
}

export interface PlantItem {
  id: string;
  name: string;
  everyDays: number;
  daysUntilWater: number; // <= 0 means thirsty
  kind: "monstera" | "cactus" | "fern" | "snake";
}

export interface BookItem {
  id: string;
  title: string;
  author: string;
  initials: string;
  pages: number;
  currentPage: number;
  status: "read" | "reading" | "want";
  cover?: string;
  spineColor: string;
  height: number;
  year?: number;
  rating?: number;
  notes?: string;
  /** SHA-256 and size of an added PDF. The file itself stays on the device. */
  fileHash?: string;
  fileSize?: number;
  /** The cover and spine colour the person chose. */
  coverTone?: ToneKey;
  /** The furthest page already counted as read, kept when the book is turned back. */
  readTo?: number;
}

export interface FlashcardItem {
  id: string;
  prompt: string;
  hint: string;
  answer: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  title: string;
  body: string;
  mood: "Rough" | "Low" | "Okay" | "Good" | "Great";
  tags: string[];
  dateKey?: string; // YYYY-MM-DD; absent on entries saved before schema 3
}

export interface ToastItem {
  id: string;
  title: string;
  subtitle: string;
  tone: ToneKey;
  icon: "steps" | "heart" | "check" | "water" | "sparkle" | "coffee" | "plant";
  action?: { label: string; run: () => void };
}

/**
 * Everything that belongs to one calendar day. Past days live in
 * PlannerState.days; today's values stay in the top-level fields until the day
 * rolls over. One record per day is also the unit that will sync.
 */
export interface DayRecord {
  date: string; // YYYY-MM-DD
  tasks: TaskItem[]; // tasks finished that day; unfinished ones carry forward
  blocks: ScheduleBlock[];
  habitsDone: string[]; // habit ids
  notes: QuickNote[];
  focusSessions: number;
  focusMinutes: number;
  flowers: number;
  mood: number | null; // 0..4
  waterGlasses: number;
  steps: number;
  sleepBedMin: number | null;
  sleepWakeMin: number | null;
  plate: PlannerState["plate"];
  exerciseSets: Record<string, boolean[]>; // exercise id -> sets
  expenses: ExpenseItem[];
  gratitude: string[];
  waterLastTime?: string;
}

export interface WeekPlanChip {
  id: string;
  t: string;
  c: string;
}

export interface GoalExtras {
  target: string;
  notes: string;
  order: string[];
  habitIds: string[] | null;
}

export interface WeeklyReview {
  highlight: string;
  nextFocus: string;
  priorities?: string[];
  word?: string;
  /** The answer to "What will you change?"; `highlight` holds "What went well?". */
  willChange?: string;
  /** By slot, the title the review last gave that slot's Monday task. */
  tasked?: string[];
}

/** While running, `endsAt` is the truth; while paused, `secondsLeft` is. */
export interface FocusTimer {
  mode: 25 | 50;
  taskId: string | null;
  endsAt: number | null; // epoch ms
  secondsLeft: number;
}

export interface PlannerState {
  schemaVersion: 3;
  /** The day the top-level "today" fields belong to. */
  currentDate: string; // YYYY-MM-DD
  days: Record<string, DayRecord>;
  /** Spend known only as a monthly total (demo history), by "YYYY-MM" then category. */
  monthBaseline: Record<string, Partial<Record<ExpenseItem["category"], number>>>;
  weekPlan: Record<string, WeekPlanChip[]>; // by date
  packed: Record<string, boolean>;
  plannedMeals: string[];
  weeklyReviews: Record<string, WeeklyReview>; // by Monday's date
  goalExtras: Record<string, Partial<GoalExtras>>;
  focusTimer: FocusTimer;
  /** The day the sleep times were last set by hand; only then do they go into a record. */
  sleepSetOn?: string;
  gratitudeRun?: Run;
  theme: ThemeMode;
  weather: WeatherMode;
  xp: number;
  level: number;
  blocks: ScheduleBlock[];
  tasks: TaskItem[];
  laterTasks: TaskItem[]; // dated after today, by date; they join tasks on that day
  habits: HabitItem[];
  notes: QuickNote[];
  focusSessionsDone: number;
  focusSessionsTotal: number;
  focusMinutesToday: number;
  todayMood: number | null; // 0..4
  waterGlasses: number;
  waterGoal: number;
  waterLastTime: string;
  steps: number;
  stepsGoal: number;
  sleepBedMin: number; // 23:15 = 23*60+15
  sleepWakeMin: number; // 06:45 = 6*60+45
  plate: { vegetables: number; protein: number; grains: number; fruit: number };
  groceries: { id: string; text: string; done: boolean }[];
  exercises: WorkoutExercise[];
  goals: GoalItem[];
  selectedGoalId: string;
  trips: TripItem[];
  calendarEvents: CalendarEvent[];
  unscheduled: string[];
  dailyBudget: number;
  /** Not there until it is set; see monthBudget in money.ts. */
  monthBudget?: number;
  expenses: ExpenseItem[];
  bills: BillItem[];
  savingsJars: SavingsJar[];
  family: FamilyMember[];
  turnChores: TurnChore[];
  birthdays: BirthdayItem[];
  sharedLists: SharedListItem[];
  contacts: ContactBubble[];
  plants: PlantItem[];
  books: BookItem[];
  bookQueueIds: string[];
  /** Deleted books, so another device cannot bring one back. */
  removedBookIds?: string[];
  /** Not part of any day. Absent on planners saved before it existed. */
  sticky?: StickyItem[];
  /** Deleted sticky items, so another device cannot bring one back. */
  removedStickyIds?: string[];
  /** data/prefs and data/extras as stored; not there until something is set. See planner-docs.ts. */
  prefs?: KeptDoc;
  extras?: KeptDoc;
  spanishStreak: number;
  spanishXp: number;
  flashcardIndex: number;
  gratitude: string[];
  gratitudeStreak: number;
  journalEntries: JournalEntry[];
  gardenFlowers: number[]; // Mon-Sun counts
}
