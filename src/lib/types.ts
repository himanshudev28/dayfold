export type ViewId =
  | "today"
  | "calendar"
  | "plans"
  | "health"
  | "money"
  | "family"
  | "library"
  | "journal";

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
}

export interface QuickNote {
  id: string;
  time: string;
  text: string;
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
  billId?: string; // when set, "done" mirrors that bill's paid state
}

export interface WorkoutExercise {
  id: string;
  name: string;
  detail: string;
  muscles: string[];
  sets: boolean[];
  tone: ToneKey;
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
  avatar: string;
  tone: ToneKey;
  helpedCount: number;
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
  daysLeft: number;
  tone: ToneKey;
  gifts: { id: string; text: string; done: boolean }[];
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
}

export interface ToastItem {
  id: string;
  title: string;
  subtitle: string;
  tone: ToneKey;
  icon: "steps" | "heart" | "check" | "water" | "sparkle" | "coffee" | "plant";
}

export interface PlannerState {
  theme: ThemeMode;
  scene: SceneMode;
  weather: WeatherMode;
  xp: number;
  level: number;
  blocks: ScheduleBlock[];
  tasks: TaskItem[];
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
  spanishStreak: number;
  spanishXp: number;
  flashcardIndex: number;
  gratitude: string[];
  gratitudeStreak: number;
  journalEntries: JournalEntry[];
  gardenFlowers: number[]; // Mon-Sun counts
}
