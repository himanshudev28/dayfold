import { addDays, diffDays, formatDayMonth, fromKey, monthKey, weekKeys, weekdayIndex } from "./dates";
import { blankRecord, SPEND_CATEGORY_IDS } from "./day";
import type { DayRecord, ExpenseItem, PlannerState, ToneKey } from "./types";

/** The demo was written as if today were this day. */
export const SEED_ANCHOR = "2026-12-26";

export const TONE_HEX: Record<ToneKey, string> = {
  blue: "#3451e8",
  violet: "#7c5cff",
  coral: "#e5486a",
  green: "#0e9f6e",
  sky: "#1d8fe1",
  sun: "#d48a00",
  pink: "#e0559b",
  ink: "#0e1530",
};

export const TONE_GRADIENT: Record<ToneKey, string> = {
  blue: "linear-gradient(135deg, #4b6bff 0%, #3451e8 100%)",
  violet: "linear-gradient(135deg, #987aff 0%, #6f4bf5 100%)",
  coral: "linear-gradient(135deg, #ff6d8d 0%, #e5486a 100%)",
  green: "linear-gradient(135deg, #2cc892 0%, #0e9f6e 100%)",
  sky: "linear-gradient(135deg, #4cb4f8 0%, #1d8fe1 100%)",
  sun: "linear-gradient(135deg, #ffc44d 0%, #e09200 100%)",
  pink: "linear-gradient(135deg, #f47ab8 0%, #d94a91 100%)",
  ink: "linear-gradient(135deg, #3a4370 0%, #0e1530 100%)",
};

export const SPANISH_CARDS = [
  {
    id: "sp1",
    prompt: "“The library is open until nine.”",
    hint: "opening hours",
    answer: "La biblioteca está abierta hasta las nueve.",
  },
  {
    id: "sp2",
    prompt: "“Could we have two coffees, please?”",
    hint: "ordering at a café",
    answer: "¿Podríamos tomar dos cafés, por favor?",
  },
  {
    id: "sp3",
    prompt: "“I love walking by the sea in the morning.”",
    hint: "a morning habit",
    answer: "Me encanta caminar junto al mar por la mañana.",
  },
  {
    id: "sp4",
    prompt: "“Don’t forget to bring a light jacket.”",
    hint: "before heading out",
    answer: "No olvides llevar una chaqueta ligera.",
  },
];

// Mon–Fri total 17.8h; Saturday is filled live from focusMinutesToday (50m -> 18.6h total)
export const WEEKLY_FOCUS_HOURS = [
  { day: "Mon", date: "21", hours: 3.8, active: false },
  { day: "Tue", date: "22", hours: 4.1, active: false },
  { day: "Wed", date: "23", hours: 2.9, active: false },
  { day: "Thu", date: "24", hours: 3.4, active: false },
  { day: "Fri", date: "25", hours: 3.6, active: false },
  { day: "Sat", date: "26", hours: 0, active: true },
  { day: "Sun", date: "27", hours: 0, active: false },
];

export const BUSY_HOURS = [
  0, 0, 1.0, 0.9, 1.0, 0.25, 0.5, 0.6, 0.5, 0, 0.9, 0.7, 0.4, 0, 0, 0.5, 0, 0,
];

export const INITIAL_STEPS_WEEK = [
  { day: "Mon", steps: 6240 },
  { day: "Tue", steps: 8410 },
  { day: "Wed", steps: 5120 },
  { day: "Thu", steps: 9830 },
  { day: "Fri", steps: 4280 },
  { day: "Sat", steps: 4280, today: true },
  { day: "Sun", steps: 0 },
];

export const MONTHLY_SPEND = [
  { month: "Jul", amount: 2210 },
  { month: "Aug", amount: 2580 },
  { month: "Sep", amount: 2140 },
  { month: "Oct", amount: 2320 },
  { month: "Nov", amount: 2050 },
  { month: "Dec", amount: 1690 },
];

export const SPEND_CATEGORIES = [
  { name: "Home", amount: 640, color: "#e8a519" },
  { name: "Food", amount: 425, color: "#e5486a" },
  { name: "Fun", amount: 210, color: "#7c5cff" },
  { name: "Shopping", amount: 180, color: "#e0559b" },
  { name: "Transport", amount: 140, color: "#1d8fe1" },
  { name: "Health", amount: 89, color: "#0e9f6e" },
] as const;

type DemoFields = Omit<
  PlannerState,
  | "schemaVersion"
  | "currentDate"
  | "days"
  | "laterTasks"
  | "monthBaseline"
  | "weekPlan"
  | "packed"
  | "plannedMeals"
  | "weeklyReviews"
  | "goalExtras"
  | "focusTimer"
>;

const DEMO: DemoFields = {
  theme: "light",
  weather: "clear",
  xp: 38,
  level: 15,
  blocks: [
    {
      id: "b1",
      title: "Morning run",
      startMin: 7 * 60,
      durationMin: 45,
      subtitle: "Riverside loop",
      tone: "green",
      category: "Health",
      done: true,
      location: "Riverside loop",
    },
    {
      id: "b2",
      title: "Deep work: pitch deck",
      startMin: 9 * 60,
      durationMin: 120,
      subtitle: "Focus mode",
      tone: "blue",
      category: "Work",
      subtasksDone: 1,
      subtasksTotal: 4,
      location: "Focus mode",
      notes: "Open with the customer quote. Keep it to 12 slides.",
      checklist: [
        { id: "c1", text: "Story outline", done: true },
        { id: "c2", text: "Customer quote slide", done: false },
        { id: "c3", text: "Pricing slide", done: false },
        { id: "c4", text: "Send draft to Leo", done: false },
      ],
    },
    {
      id: "b3",
      title: "Design review",
      startMin: 11 * 60 + 30,
      durationMin: 45,
      subtitle: "Studio · 4 people",
      tone: "violet",
      category: "Work",
      location: "Studio · 4 people",
    },
    {
      id: "b4",
      title: "Lunch with Ana",
      startMin: 13 * 60,
      durationMin: 60,
      subtitle: "Café Lumen",
      tone: "coral",
      category: "Family",
      location: "Café Lumen",
      notes: "Ask about the ceramics class for her birthday.",
      checklist: [],
    },
    {
      id: "b5",
      title: "Inbox + admin",
      startMin: 14 * 60 + 30,
      durationMin: 45,
      subtitle: "Today's plan",
      tone: "sun",
      category: "Work",
    },
    {
      id: "b6",
      title: "Write chapter 3",
      startMin: 16 * 60,
      durationMin: 90,
      subtitle: "Library",
      tone: "sky",
      category: "Me",
      location: "Library",
    },
    {
      id: "b7",
      title: "Yoga",
      startMin: 18 * 60 + 30,
      durationMin: 60,
      subtitle: "Flow studio",
      tone: "green",
      category: "Health",
      location: "Flow studio",
    },
    {
      id: "b8",
      title: "Read + wind down",
      startMin: 21 * 60,
      durationMin: 60,
      subtitle: "The Lantern Keeper",
      tone: "violet",
      category: "Me",
    },
  ],
  tasks: [
    {
      id: "t1",
      title: "Finish the pitch deck story",
      category: "Work",
      duration: "1h 30m",
      done: false,
      starred: true,
      subtasks: [
        { id: "st1", text: "Open with customer quote", done: true },
        { id: "st2", text: "Tighten problem slide", done: false },
        { id: "st3", text: "Add pricing table", done: false },
      ],
    },
    {
      id: "t2",
      title: "Send invoice to Northwind",
      category: "Money",
      duration: "10m",
      done: true,
      starred: true,
    },
    {
      id: "t3",
      title: "Book dentist for January",
      category: "Health",
      duration: "5m",
      done: false,
      starred: true,
      note: "Prefer Tuesday morning.",
    },
    {
      id: "t4",
      title: "Reply to Leo about the trip",
      category: "Life",
      duration: "10m",
      done: false,
      starred: false,
    },
    {
      id: "t5",
      title: "Order printer ink",
      category: "Home",
      duration: "5m",
      done: false,
      starred: false,
    },
    {
      id: "t6",
      title: "Outline next week's posts",
      category: "Work",
      duration: "30m",
      done: false,
      starred: false,
    },
    {
      id: "t7",
      title: "Water the plants",
      category: "Home",
      duration: "5m",
      done: true,
      starred: false,
    },
  ],
  habits: [
    {
      id: "h1",
      name: "Water",
      target: "8 glasses",
      icon: "water",
      tone: "sky",
      streak: 12,
      days: [true, true, true, true, true, false, false],
      doneToday: false,
    },
    {
      id: "h2",
      name: "Read",
      target: "20 pages",
      icon: "read",
      tone: "violet",
      streak: 2,
      days: [true, true, true, true, false, false, false],
      doneToday: false,
    },
    {
      id: "h3",
      name: "Move",
      target: "30 minutes",
      icon: "move",
      tone: "green",
      streak: 3,
      days: [true, false, true, true, true, false, false],
      doneToday: false,
    },
    {
      id: "h4",
      name: "Breathe",
      target: "10 minutes",
      icon: "breathe",
      tone: "coral",
      streak: 21,
      days: [true, false, true, false, true, false, false],
      doneToday: false,
    },
    {
      id: "h5",
      name: "Journal",
      target: "3 lines",
      icon: "journal",
      tone: "sun",
      streak: 0,
      days: [false, true, true, false, false, false, false],
      doneToday: false,
      isNew: true,
    },
    {
      id: "h6",
      name: "Sleep",
      target: "In bed by 23:15",
      icon: "sleep",
      tone: "blue",
      streak: 5,
      days: [true, true, false, true, true, false, false],
      doneToday: false,
    },
  ],
  notes: [
    {
      id: "n1",
      time: "08:12",
      text: "Deck: open with the customer quote, not the chart.",
    },
    {
      id: "n2",
      time: "08:40",
      text: "Ana's birthday is the 29th. Ceramics class voucher?",
    },
    {
      id: "n3",
      time: "09:05",
      text: "Chapter 3 ends at the harbour. Keep it short.",
    },
  ],
  sticky: [
    { id: "sk1", text: "Spare key is in the blue box, top drawer.", kind: "note", done: false },
    { id: "sk2", text: "Get the bike serviced", kind: "todo", done: false },
  ],
  focusSessionsDone: 2,
  focusSessionsTotal: 6,
  focusMinutesToday: 50,
  todayMood: null,
  waterGlasses: 3,
  waterGoal: 8,
  waterLastTime: "08:50",
  steps: 4280,
  stepsGoal: 8000,
  sleepBedMin: 23 * 60 + 15,
  sleepWakeMin: 6 * 60 + 45,
  plate: { vegetables: 1, protein: 1, grains: 1, fruit: 0 },
  groceries: [
    { id: "g1", text: "Avocados", done: false },
    { id: "g2", text: "Black beans", done: false },
    { id: "g3", text: "Broccoli", done: false },
    { id: "g4", text: "Carrots", done: true },
    { id: "g5", text: "Chickpeas", done: false },
    { id: "g6", text: "Coconut milk", done: false },
    { id: "g7", text: "Courgette", done: false },
    { id: "g8", text: "Lemons", done: false },
    { id: "g9", text: "Onions", done: true },
    { id: "g10", text: "Parmesan", done: false },
    { id: "g11", text: "Pasta", done: false },
    { id: "g12", text: "Peas", done: false },
    { id: "g13", text: "Potatoes", done: false },
    { id: "g14", text: "Red lentils", done: true },
    { id: "g15", text: "Rice", done: false },
    { id: "g16", text: "Salmon", done: false },
    { id: "g17", text: "Spinach", done: false },
    { id: "g18", text: "Tomatoes", done: false },
    { id: "g19", text: "Tortillas", done: false },
  ],
  exercises: [
    {
      id: "ex1",
      name: "Push-ups",
      detail: "3 × 12 reps · Chest, Arms",
      muscles: ["Chest", "Arms"],
      sets: [true, true, true],
      tone: "coral",
    },
    {
      id: "ex2",
      name: "Dumbbell press",
      detail: "3 × 10 × 8 kg · Shoulders, Arms",
      muscles: ["Shoulders", "Arms"],
      sets: [true, false, false],
      tone: "sun",
    },
    {
      id: "ex3",
      name: "Bent-over row",
      detail: "3 × 10 × 10 kg · Upper back, Arms",
      muscles: ["Upper back", "Arms"],
      sets: [false, false, false],
      tone: "sky",
    },
    {
      id: "ex4",
      name: "Plank",
      detail: "3 × 45 sec · Core",
      muscles: ["Core"],
      sets: [false, false, false],
      tone: "green",
    },
    {
      id: "ex5",
      name: "Goblet squat",
      detail: "2 × 12 × 12 kg · Legs, Core",
      muscles: ["Legs", "Core"],
      sets: [false, false],
      tone: "violet",
    },
  ],
  goals: [
    {
      id: "goal1",
      shortTitle: "Half marathon",
      title: "Run a half marathon",
      tagline: "Feel strong at 35",
      tone: "green",
      milestones: [
        { id: "m1", text: "Run 5k without stopping", done: true },
        { id: "m2", text: "Run 10k", done: true },
        { id: "m3", text: "Sign up for the race", done: true },
        { id: "m4", text: "Long run of 18k", done: false },
        { id: "m5", text: "Race day", done: false },
      ],
    },
    {
      id: "goal2",
      shortTitle: "First draft",
      title: "Write the first draft",
      tagline: "200 words every morning",
      tone: "violet",
      milestones: [
        { id: "m6", text: "Outline all 12 chapters", done: true },
        { id: "m7", text: "Chapters 1–2", done: true },
        { id: "m8", text: "Chapters 3–5", done: false },
        { id: "m9", text: "Chapters 6–9", done: false },
        { id: "m10", text: "Complete draft", done: false },
      ],
    },
    {
      id: "goal3",
      shortTitle: "Bali fund",
      title: "Save for Bali",
      tagline: "Two quiet weeks in October",
      tone: "blue",
      milestones: [
        { id: "m11", text: "First ₹1,000", done: true },
        { id: "m12", text: "Reach ₹2,000", done: true },
        { id: "m13", text: "Book flights", done: true },
        { id: "m14", text: "Final ₹1,200", done: false },
      ],
    },
    {
      id: "goal4",
      shortTitle: "Spanish",
      title: "Learn Spanish basics",
      tagline: "Hold a 10-minute chat",
      tone: "coral",
      milestones: [
        { id: "m15", text: "30-day streak", done: true },
        { id: "m16", text: "Finish unit 1", done: false },
        { id: "m17", text: "Read a short story", done: false },
        { id: "m18", text: "First café chat", done: false },
      ],
    },
  ],
  selectedGoalId: "goal1",
  trips: [
    {
      id: "tr1",
      title: "Goa trip",
      dates: "10–17 Jan 2027",
      daysAway: 15,
      location: "Palolem & Assagao",
      tone: "sky",
      budget: 2400,
      saved: 1850,
      packing: [
        { id: "p1", text: "Passport & boarding pass", done: true },
        { id: "p2", text: "Linen shirts", done: false },
        { id: "p3", text: "Reef-safe sunscreen", done: false },
        { id: "p4", text: "Book: Paper Moons", done: true },
      ],
    },
    {
      id: "tr2",
      title: "Spring cabin",
      dates: "14–16 Mar 2027",
      daysAway: 78,
      location: "Blue Ridge Woods",
      tone: "green",
      budget: 680,
      saved: 420,
      packing: [
        { id: "p5", text: "Hiking boots", done: false },
        { id: "p6", text: "Wool blanket", done: false },
      ],
    },
    {
      id: "tr3",
      title: "Bali escape",
      dates: "12–26 Oct 2027",
      daysAway: 290,
      location: "Ubud & Uluwatu",
      tone: "coral",
      budget: 3200,
      saved: 2150,
      packing: [
        { id: "p7", text: "Travel adapter", done: false },
        { id: "p8", text: "Snorkel mask", done: false },
      ],
    },
  ],
  calendarEvents: [
    { id: "ce1", date: "2026-12-01", title: "Rent · ₹1,250", category: "Money", tone: "sun", kind: "bill" },
    { id: "ce2", date: "2026-12-03", title: "Gym · ₹39", category: "Money", tone: "sun", kind: "bill" },
    { id: "ce3", date: "2026-12-09", title: "Cloud storage · ₹3", category: "Money", tone: "sun", kind: "bill" },
    { id: "ce4", date: "2026-12-14", title: "Internet · ₹45", category: "Money", tone: "sun", kind: "bill" },
    { id: "ce5", date: "2026-12-20", time: "08:30", title: "Car service", category: "Me", tone: "sun", kind: "event" },
    { id: "ce6", date: "2026-12-21", title: "Phone · ₹28", category: "Money", tone: "sun", kind: "bill" },
    { id: "ce7", date: "2026-12-22", time: "09:30", title: "Team stand-up", category: "Work", tone: "blue", kind: "event", weekly: true },
    { id: "ce8", date: "2026-12-23", time: "19:00", title: "Spanish class", category: "Me", tone: "violet", kind: "event", weekly: true },
    { id: "ce9", date: "2026-12-24", title: "Spotify · ₹11", category: "Money", tone: "sun", kind: "bill" },
    { id: "ce10", date: "2026-12-24", time: "16:00", title: "Coffee with Leo", category: "Me", tone: "violet", kind: "event" },
    { id: "ce13", date: "2026-12-27", title: "Send Goa packing list", category: "Trips", tone: "coral", kind: "task" },
    { id: "ce14", date: "2026-12-27", title: "Electricity · ₹64", category: "Money", tone: "sun", kind: "bill", billId: "bl1" },
    { id: "ce22", date: "2026-12-27", time: "18:00", title: "Kiki's swim class", category: "Family", tone: "pink", kind: "event", weekly: true },
    { id: "ce15", date: "2026-12-28", time: "10:00", title: "Pottery class", category: "Me", tone: "violet", kind: "event" },
    { id: "ce16", date: "2026-12-29", title: "Ana's birthday · 34", category: "Family", tone: "pink", kind: "birthday" },
    { id: "ce17", date: "2026-12-29", time: "09:30", title: "Team stand-up", category: "Work", tone: "blue", kind: "event", weekly: true },
    { id: "ce18", date: "2026-12-29", time: "14:00", title: "Pitch to Northwind", category: "Work", tone: "blue", kind: "event" },
    { id: "ce19", date: "2026-12-30", time: "09:30", title: "Dentist check-up", category: "Health", tone: "green", kind: "event" },
    { id: "ce20", date: "2026-12-30", time: "19:00", title: "Spanish class", category: "Me", tone: "violet", kind: "event", weekly: true },
    { id: "ce21", date: "2026-12-31", time: "12:30", title: "Team holiday lunch", category: "Work", tone: "blue", kind: "event" },
    { id: "ce23", date: "2027-01-01", title: "Renew passport", category: "Me", tone: "violet", kind: "task" },
    { id: "ce24", date: "2027-01-01", title: "Rent · ₹1,250", category: "Money", tone: "sun", kind: "bill", billId: "bl2" },
    { id: "ce25", date: "2027-01-02", title: "Christmas at Rosa's", category: "Family", tone: "pink", kind: "event" },
    { id: "ce26", date: "2027-01-03", title: "Gym · ₹39", category: "Money", tone: "sun", kind: "bill", billId: "bl3" },
    { id: "ce27", date: "2027-01-03", time: "18:00", title: "Kiki's swim class", category: "Family", tone: "pink", kind: "event", weekly: true },
    { id: "ce28", date: "2027-01-04", time: "07:00", title: "Long run with Sam", category: "Health", tone: "green", kind: "event" },
    { id: "ce29", date: "2027-01-05", time: "09:30", title: "Team stand-up", category: "Work", tone: "blue", kind: "event", weekly: true },
    { id: "ce30", date: "2027-01-06", time: "19:00", title: "Spanish class", category: "Me", tone: "violet", kind: "event", weekly: true },
    { id: "ce31", date: "2027-01-06", time: "19:00", title: "Book club", category: "Me", tone: "violet", kind: "event" },
    { id: "ce32", date: "2027-01-08", time: "19:30", title: "New Year's dinner", category: "Family", tone: "pink", kind: "event" },
    { id: "ce33", date: "2027-01-09", title: "Cloud storage · ₹3", category: "Money", tone: "sun", kind: "bill", billId: "bl4" },
    { id: "ce34", date: "2027-01-10", title: "Goa trip", category: "Trips", tone: "coral", kind: "trip" },
    { id: "ce35", date: "2027-01-10", time: "18:00", title: "Kiki's swim class", category: "Family", tone: "pink", kind: "event", weekly: true },
  ],
  unscheduled: [
    "Long run of 18k",
    "Chapters 3–5",
    "Book flights",
    "Finish unit 1",
  ],
  dailyBudget: 60,
  expenses: [
    { id: "e1", label: "Flat white", amount: 4.5, category: "Food", time: "08:05" },
    { id: "e2", label: "Metro card top-up", amount: 10.0, category: "Transport", time: "08:30" },
    { id: "e3", label: "Pharmacy", amount: 3.5, category: "Health", time: "09:50" },
  ],
  bills: [
    { id: "bl1", name: "Electricity", initial: "E", dueLabel: "Due tomorrow", dueDay: 27, amount: 64, paid: false, tone: "sun" },
    { id: "bl2", name: "Rent", initial: "R", dueLabel: "Due in 6 days", dueDay: 1, amount: 1250, paid: false, tone: "blue" },
    { id: "bl3", name: "Gym", initial: "G", dueLabel: "Due in 8 days", dueDay: 3, amount: 39, paid: false, tone: "ink", isSub: true },
    { id: "bl4", name: "Cloud storage", initial: "C", dueLabel: "Due in 14 days", dueDay: 9, amount: 3, paid: false, tone: "sky", isSub: true },
    { id: "bl5", name: "Internet", initial: "I", dueLabel: "Due in 19 days", dueDay: 14, amount: 45, paid: false, tone: "violet", isSub: true },
    { id: "bl6", name: "Phone", initial: "P", dueLabel: "Due in 26 days", dueDay: 21, amount: 28, paid: false, tone: "sky", isSub: true },
    { id: "bl7", name: "Spotify", initial: "S", dueLabel: "Due in 29 days", dueDay: 24, amount: 11, paid: false, tone: "green", isSub: true },
  ],
  savingsJars: [
    { id: "j1", name: "Bali trip", subtitle: "3 mo to go · Mar 2027 · G...", saved: 2150, target: 3200, monthly: 350, tone: "sky", presets: [25, 100, 350] },
    { id: "j2", name: "New laptop", subtitle: "6 mo to go · Jun 2027", saved: 640, target: 1800, monthly: 200, tone: "violet", presets: [25, 100, 200] },
    { id: "j3", name: "Rainy-day fund", subtitle: "3 mo to go · Mar 2027", saved: 4890, target: 6000, monthly: 400, tone: "green", presets: [25, 100, 400] },
  ],
  family: [
    { id: "maya", name: "You", role: "Owner", avatar: "/family/maya.webp", tone: "coral", helpedCount: 7 },
    { id: "arjun", name: "Arjun", role: "Dad", avatar: "/family/arjun.webp", tone: "blue", helpedCount: 5 },
    { id: "kiki", name: "Kiki", role: "8 years", avatar: "/family/kiki.webp", tone: "sun", helpedCount: 4 },
    { id: "rosa", name: "Rosa", role: "Grandma", avatar: "/family/rosa.webp", tone: "violet", helpedCount: 6 },
  ],
  turnChores: [
    { id: "tc1", name: "School run", icon: "car", currentId: "arjun", nextId: "maya" },
    { id: "tc2", name: "Dinner", icon: "pan", currentId: "arjun", nextId: "rosa" },
    { id: "tc3", name: "Dishes", icon: "dishes", currentId: "kiki", nextId: "arjun" },
    { id: "tc4", name: "Bins out", icon: "trash", currentId: "kiki", nextId: "arjun" },
  ],
  birthdays: [
    {
      id: "bd1",
      name: "Ana",
      dateLabel: "29 Dec · turns 34",
      turns: 34,
      daysLeft: 3,
      tone: "coral",
      gifts: [
        { id: "gf1", text: "Ceramics class voucher", done: false },
        { id: "gf2", text: "Book a table at Lumen", done: false },
        { id: "gf3", text: "Card from Kiki", done: false },
      ],
    },
    { id: "bd2", name: "Kiki", dateLabel: "14 Jan · turns 9", turns: 9, daysLeft: 19, tone: "sun", gifts: [] },
    { id: "bd3", name: "Rosa", dateLabel: "2 Mar · turns 71", turns: 71, daysLeft: 65, tone: "violet", gifts: [] },
  ],
  sharedLists: [
    { id: "sl1", list: "chores", text: "Fix the wobbly chair", assigneeId: "arjun", done: false },
    { id: "sl2", list: "chores", text: "Book the boiler service", assigneeId: "maya", done: false },
    { id: "sl3", list: "chores", text: "Fold the laundry", assigneeId: "rosa", done: false },
    { id: "sl4", list: "chores", text: "Tidy the toy corner", assigneeId: "kiki", done: true },
    { id: "sl5", list: "groceries", text: "Sourdough loaf", assigneeId: "maya", done: false },
    { id: "sl6", list: "groceries", text: "Oat milk (2)", assigneeId: "arjun", done: true },
    { id: "sl7", list: "groceries", text: "Strawberries", assigneeId: "kiki", done: false },
  ],
  contacts: [
    { id: "c1", name: "Mum", daysSince: 9, tone: "coral" },
    { id: "c2", name: "Leo", daysSince: 21, tone: "blue" },
    { id: "c3", name: "Sam", daysSince: 34, tone: "violet" },
    { id: "c4", name: "Uncle Ravi", daysSince: 15, tone: "sun" },
    { id: "c5", name: "Priya", daysSince: 3, tone: "green" },
  ],
  plants: [
    { id: "pl1", name: "Monty", everyDays: 4, daysUntilWater: -1, kind: "monstera" },
    { id: "pl2", name: "Spike", everyDays: 14, daysUntilWater: 8, kind: "cactus" },
    { id: "pl3", name: "Fernanda", everyDays: 2, daysUntilWater: -1, kind: "fern" },
    { id: "pl4", name: "Sly", everyDays: 10, daysUntilWater: 8, kind: "snake" },
  ],
  books: [
    { id: "bk1", title: "The Lantern Keeper", author: "Iris Vale", initials: "IV", pages: 320, currentPage: 142, status: "reading", cover: "/covers/lantern-keeper.webp", spineColor: "#3451e8", height: 156 },
    { id: "bk2", title: "Salt & Ember", author: "Tomas Rhee", initials: "TR", pages: 288, currentPage: 288, status: "read", spineColor: "#b23b56", height: 142, rating: 5, notes: "The cooking letters made me hungry." },
    { id: "bk3", title: "A Quiet Kind of Fast", author: "Jules Oh", initials: "JO", pages: 210, currentPage: 210, status: "read", spineColor: "#342a68", height: 132 },
    { id: "bk4", title: "North of the Orchard", author: "Lena Marr", initials: "LM", pages: 304, currentPage: 304, status: "read", spineColor: "#148c60", height: 148 },
    { id: "bk5", title: "Small Rooms, Big Weather", author: "Pell Adair", initials: "PA", pages: 240, currentPage: 0, status: "want", cover: "/covers/small-rooms.webp", spineColor: "#4f8df5", height: 140 },
    { id: "bk6", title: "The Cartographer's Daughter", author: "Mina Sol", initials: "MS", pages: 410, currentPage: 0, status: "want", cover: "/covers/cartographers-daughter.webp", spineColor: "#a066f5", height: 162 },
    { id: "bk7", title: "Ninety Days of Bread", author: "Asha Fox", initials: "AF", pages: 260, currentPage: 260, status: "read", spineColor: "#ea9a17", height: 144 },
    { id: "bk8", title: "Paper Moons", author: "Sade Ivers", initials: "SI", pages: 264, currentPage: 0, status: "want", cover: "/covers/paper-moons.webp", spineColor: "#ee6385", height: 136 },
    { id: "bk9", title: "How Rivers Remember", author: "Kai Okafor", initials: "KO", pages: 298, currentPage: 298, status: "read", spineColor: "#1c9fe0", height: 152 },
    { id: "bk10", title: "The Slow Garden", author: "Rina Lee", initials: "RL", pages: 192, currentPage: 192, status: "read", spineColor: "#25b583", height: 138 },
    { id: "bk11", title: "Field Notes on Joy", author: "Bea Hart", initials: "BH", pages: 224, currentPage: 0, status: "want", cover: "/covers/field-notes-on-joy.webp", spineColor: "#e6b834", height: 134 },
    { id: "bk12", title: "Under the Copper Sky", author: "Rami Malik", initials: "RM", pages: 340, currentPage: 340, status: "read", spineColor: "#e2589c", height: 150 },
    { id: "bk13", title: "Atlas of Small Things", author: "Noor Haddad", initials: "NH", pages: 290, currentPage: 0, status: "want", cover: "/covers/atlas-of-small-things.webp", spineColor: "#5e6ef7", height: 145 },
    { id: "bk14", title: "Tidewater", author: "Eli Cross", initials: "EC", pages: 276, currentPage: 276, status: "read", spineColor: "#394bf0", height: 140 },
  ],
  bookQueueIds: ["bk6", "bk8", "bk5", "bk13", "bk11"],
  spanishStreak: 17,
  spanishXp: 0,
  flashcardIndex: 0,
  gratitude: ["", "", ""],
  gratitudeStreak: 0,
  journalEntries: [
    {
      id: "je1",
      date: "17 Dec",
      title: "The deck finally has a spine",
      body: "Moved the customer quote to slide one and everything after it made sense. Stop opening with charts.",
      mood: "Good",
      tags: ["work", "win"],
    },
    {
      id: "je2",
      date: "15 Dec",
      title: "Slow Monday",
      body: "Woke tired, skipped the run, did a short walk instead. That was enough. Early night.",
      mood: "Low",
      tags: ["rest"],
    },
    {
      id: "je3",
      date: "13 Dec",
      title: "Market with Ana",
      body: "Bought too many oranges and a small blue bowl. We talked about the ceramics class for an hour.",
      mood: "Great",
      tags: ["friends", "weekend"],
    },
    {
      id: "je4",
      date: "10 Dec",
      title: "Chapter 3 draft",
      body: "Wrote 1,800 words at the library. The harbour scene still needs a reason to exist.",
      mood: "Good",
      tags: ["writing"],
    },
    {
      id: "je5",
      date: "6 Dec",
      title: "Saying no",
      body: "Turned down the weekend workshop. Felt guilty for ten minutes, then relieved for the rest of the day.",
      mood: "Okay",
      tags: ["boundaries"],
    },
  ],
  gardenFlowers: [3, 4, 2, 5, 3, 2, 0],
};


/* ---------- Demo history and date shifting ---------- */

/* Monday to Friday of the anchor week, then the Sunday before it */
const HISTORY_FOCUS_HOURS = [3.8, 4.1, 2.9, 3.4, 3.6];
const HISTORY_STEPS = [6240, 8410, 5120, 9830, 4280];
const HISTORY_SLEEP_HOURS = [7.3, 8.1, 5.8, 7.6, 6.9];

const DEMO_WEEK_PLAN: [string, string][][] = [
  [["Gym: legs", "#0e9f6e"], ["Pitch deck draft", "#3451e8"]],
  [["Call Mum", "#e0559b"], ["Chapter 3", "#7c5cff"]],
  [["Design review", "#3451e8"]],
  [["Long run 16k", "#0e9f6e"], ["Pay rent", "#d48a00"]],
  [["Lunch with Ana", "#e5486a"], ["Deep work", "#3451e8"], ["Yoga", "#e0559b"]],
  [["Farmers market", "#d48a00"]],
  [["Plan next week", "#5b6796"]],
];

const DEMO_GOAL_TARGETS: Record<string, string> = {
  goal1: "2027-03-14",
  goal2: "2027-06-30",
  goal3: "2027-10-12",
  goal4: "2027-05-31",
};

const BILL_DATES: Record<string, string> = {
  bl1: "2026-12-27",
  bl2: "2027-01-01",
  bl3: "2027-01-03",
  bl4: "2027-01-09",
  bl5: "2027-01-14",
  bl6: "2027-01-21",
  bl7: "2027-01-24",
};

const TRIP_NIGHTS: Record<string, number> = { tr1: 7, tr2: 2, tr3: 14 };

const ordinal = (n: number) => {
  const tail = n % 100 > 10 && n % 100 < 14 ? 0 : n % 10;
  return `${n}${["th", "st", "nd", "rd"][tail] ?? "th"}`;
};

const tripDates = (start: string, nights: number) => {
  const end = addDays(start, nights);
  const from = monthKey(start) === monthKey(end) ? `${fromKey(start).getDate()}–` : `${formatDayMonth(start)} – `;
  return `${from}${formatDayMonth(end)} ${end.slice(0, 4)}`;
};

/** Demo history for the five weekdays before the anchor, moved to end the day before `todayKey`. */
export function demoHistory(
  todayKey: string,
  habits: PlannerState["habits"],
  gardenFlowers: number[],
): Record<string, DayRecord> {
  const shift = diffDays(SEED_ANCHOR, todayKey);
  const days: Record<string, DayRecord> = {};
  HISTORY_FOCUS_HOURS.forEach((hours, i) => {
    const date = addDays(SEED_ANCHOR, i - 5 + shift);
    const minutes = Math.round(hours * 60);
    const wake = 6 * 60 + 45;
    days[date] = {
      ...blankRecord(date),
      habitsDone: habits.filter((h) => h.days[i]).map((h) => h.id),
      focusSessions: Math.min(DEMO.focusSessionsTotal, Math.round(minutes / 50)),
      focusMinutes: minutes,
      flowers: gardenFlowers[i] ?? 0,
      steps: HISTORY_STEPS[i],
      sleepBedMin: (wake - Math.round(HISTORY_SLEEP_HOURS[i] * 60) + 1440) % 1440,
      sleepWakeMin: wake,
    };
  });
  // The Sunday before had only a night's sleep on the chart
  const sunday = addDays(SEED_ANCHOR, -6 + shift);
  days[sunday] = { ...blankRecord(sunday), sleepBedMin: 21, sleepWakeMin: 6 * 60 + 45 };
  return days;
}

/** Monthly totals for the demo: the anchor month by category, the five before it as totals. */
function demoBaseline(todayKey: string): PlannerState["monthBaseline"] {
  const current: Partial<Record<ExpenseItem["category"], number>> = {};
  // Only as much of the month's spending as has had time to happen: none of it on the 1st
  const elapsed = Math.min(1, (fromKey(todayKey).getDate() - 1) / (fromKey(SEED_ANCHOR).getDate() - 1));
  for (const c of SPEND_CATEGORIES) {
    // Today's demo expenses are added on top, so they are taken out here
    const today = DEMO.expenses.filter((e) => e.category === c.name).reduce((s, e) => s + e.amount, 0);
    current[c.name] = Math.round((c.amount - today) * elapsed * 100) / 100;
  }
  const baseline: PlannerState["monthBaseline"] = { [monthKey(todayKey)]: current };
  const whole = SPEND_CATEGORIES.reduce((s, c) => s + c.amount, 0);
  let cursor = todayKey;
  for (let i = MONTHLY_SPEND.length - 2; i >= 0; i -= 1) {
    cursor = addDays(`${monthKey(cursor)}-01`, -1);
    const total = MONTHLY_SPEND[i].amount;
    const split = Object.fromEntries(
      SPEND_CATEGORY_IDS.map((id) => {
        const share = SPEND_CATEGORIES.find((c) => c.name === id)?.amount ?? 0;
        return [id, Math.round((total * share) / whole)];
      }),
    ) as Record<ExpenseItem["category"], number>;
    split.Home += total - Object.values(split).reduce((s, n) => s + n, 0);
    baseline[monthKey(cursor)] = split;
  }
  return baseline;
}

/** The demo, with every date moved so that its "today" is `todayKey`. */
export function createInitialState(todayKey: string): PlannerState {
  const demo = structuredClone(DEMO);
  const shift = diffDays(SEED_ANCHOR, todayKey);
  const move = (key: string) => addDays(key, shift);
  const monthShift =
    (Number(todayKey.slice(0, 4)) - 2026) * 12 + Number(todayKey.slice(5, 7)) - 12;
  const moveMonth = (text: string) =>
    text.replace(/(Mar|Jun) 2027/, (_, name: string) => {
      const d = new Date(2027, (name === "Mar" ? 2 : 5) + monthShift, 1);
      return d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
    });

  const days = demoHistory(todayKey, demo.habits, demo.gardenFlowers);
  const week = weekKeys(todayKey);
  const todayIdx = weekdayIndex(todayKey);

  return {
    ...demo,
    schemaVersion: 3,
    laterTasks: [],
    currentDate: todayKey,
    days,
    monthBaseline: demoBaseline(todayKey),
    // The history is by date, so the weekly ticks are rebuilt for today's weekday
    habits: demo.habits.map((h) => ({
      ...h,
      days: week.map((k) => days[k]?.habitsDone.includes(h.id) ?? false),
    })),
    gardenFlowers: week.map((k, i) =>
      i === todayIdx ? demo.gardenFlowers[weekdayIndex(SEED_ANCHOR)] : (days[k]?.flowers ?? 0),
    ),
    notes: demo.notes.map((n) =>
      n.id === "n2" ? { ...n, text: n.text.replace("29th", ordinal(fromKey(move("2026-12-29")).getDate())) } : n,
    ),
    calendarEvents: demo.calendarEvents.map((e) => ({ ...e, date: move(e.date) })),
    bills: demo.bills.map((b) => ({
      ...b,
      dueDay: fromKey(move(BILL_DATES[b.id])).getDate(),
      since: todayKey,
    })),
    sleepSetOn: todayKey,
    trips: demo.trips.map((t) => ({
      ...t,
      dates: tripDates(addDays(todayKey, t.daysAway), TRIP_NIGHTS[t.id]),
    })),
    savingsJars: demo.savingsJars.map((j) => ({ ...j, subtitle: moveMonth(j.subtitle) })),
    birthdays: demo.birthdays.map((b) => ({
      ...b,
      dateLabel: `${formatDayMonth(addDays(todayKey, b.daysLeft))} · turns ${b.turns}`,
    })),
    journalEntries: demo.journalEntries.map((e) => {
      const dateKey = move(`2026-12-${e.date.split(" ")[0].padStart(2, "0")}`);
      return { ...e, dateKey, date: formatDayMonth(dateKey) };
    }),
    weekPlan: Object.fromEntries(
      DEMO_WEEK_PLAN.map((chips, i) => {
        const first = DEMO_WEEK_PLAN.slice(0, i).reduce((s, x) => s + x.length, 0);
        return [
          move(addDays("2026-12-21", i)),
          chips.map(([t, c], j) => ({ id: `w${first + j + 1}`, t, c })),
        ];
      }),
    ),
    packed: { p1: true, p4: true, p6: true, p9: true },
    plannedMeals: ["mon", "tue", "wed", "thu", "fri"],
    weeklyReviews: {},
    goalExtras: Object.fromEntries(
      Object.entries(DEMO_GOAL_TARGETS).map(([id, target]) => [id, { target: move(target) }]),
    ),
    focusTimer: { mode: 25, taskId: null, endsAt: null, secondsLeft: 25 * 60 },
  };
}

export const INITIAL_STATE: PlannerState = createInitialState(SEED_ANCHOR);

/**
 * A planner with nothing in it, for "Start fresh". Habit and exercise
 * definitions and goals stay, and the owner is the only family member.
 */
export function createEmptyState(todayKey: string): PlannerState {
  const demo = structuredClone(DEMO);
  const { sleepSetOn, ...base } = createInitialState(todayKey);
  void sleepSetOn;
  return {
    ...base,
    days: {},
    monthBaseline: {},
    weekPlan: {},
    packed: {},
    plannedMeals: [],
    goalExtras: {},
    xp: 0,
    level: 1,
    blocks: [],
    tasks: [],
    laterTasks: [],
    habits: demo.habits.map((h) => ({ ...h, streak: 0, days: Array(7).fill(false), doneToday: false, isNew: false })),
    notes: [],
    sticky: [],
    focusSessionsDone: 0,
    focusMinutesToday: 0,
    waterGlasses: 0,
    waterLastTime: "",
    steps: 0,
    plate: { vegetables: 0, protein: 0, grains: 0, fruit: 0 },
    groceries: [],
    exercises: demo.exercises.map((e) => ({ ...e, sets: e.sets.map(() => false) })),
    goals: [],
    selectedGoalId: "",
    trips: [],
    calendarEvents: [],
    unscheduled: [],
    expenses: [],
    bills: [],
    savingsJars: [],
    family: [{ ...demo.family[0], helpedCount: 0 }],
    turnChores: [],
    birthdays: [],
    sharedLists: [],
    contacts: [],
    plants: [],
    books: [],
    bookQueueIds: [],
    spanishStreak: 0,
    spanishXp: 0,
    flashcardIndex: 0,
    gratitudeStreak: 0,
    journalEntries: [],
    gardenFlowers: Array(7).fill(0),
  };
}
