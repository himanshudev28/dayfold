<div align="center">

# Dayfold

**Your day on one calm screen — an interactive daily planner with 60fps drag-and-drop, live time-sync, and 8 calm views.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-dayfold--nine.vercel.app-3451e8?style=for-the-badge&logo=vercel&logoColor=white)](https://dayfold-nine.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Framer Motion](https://img.shields.io/badge/Framer_Motion-0055FF?style=for-the-badge&logo=framer&logoColor=white)](https://www.framer.com/motion/)

[Live Demo](https://dayfold-nine.vercel.app) · [Preview](#preview) · [All 8 Views](#screenshots-across-all-8-views) · [Features](#key-features) · [Architecture](#architecture) · [Getting Started](#getting-started)

</div>

---

## Preview

### Light Mode
![Dayfold Today View — Light Mode](docs/screenshots/today.jpg)

### Dark Mode (Live Free-Time Dial)
![Dayfold Today View — Dark Mode](docs/screenshots/today-dark.jpg)

---

## Screenshots Across All 8 Views

### Today — Drag-and-Drop Timeline & Mood / Habits
| Timeline Drag-and-Drop (`60fps` preview) | Needs Attention, Habits & Mood Tint |
| :---: | :---: |
| ![Your Day Timeline Drag](docs/screenshots/timeline-drag.jpg) | ![Needs Attention Habits and Mood](docs/screenshots/needs-mood.jpg) |

### Calendar & Plans
| Calendar (42-cell grid, drag events between days) | Plans — Goals Mountain (`41 steps`) |
| :---: | :---: |
| ![Calendar Month View](docs/screenshots/calendar.jpg) | ![Plans Mountain Goals](docs/screenshots/plans.jpg) |

| Plans — This Week (draggable chips) | Plans — Inline Weekly Review |
| :---: | :---: |
| ![Plans This Week](docs/screenshots/plans-week.jpg) | ![Plans Weekly Review](docs/screenshots/plans-review.jpg) |

### Health, Money, Family, Library & Journal
| Health (Water, Gym & Muscle Map, Steps, Sleep, Plate) | Money (Donut, Spend Chips, Bills, Savings Jars) |
| :---: | :---: |
| ![Health View](docs/screenshots/health.jpg) | ![Money View](docs/screenshots/money.jpg) |

| Family & Home (Chores, Cakes, Bubbles, Plants, Wheel) | Library (3D Cover, Reading Goal, Spanish Flip Card) |
| :---: | :---: |
| ![Family View](docs/screenshots/family.jpg) | ![Library View](docs/screenshots/library.jpg) |

| Journal (Lined Notebook, Mood Sparkline, Year in Pixels, Focus Garden) |
| :---: |
| ![Journal View](docs/screenshots/journal.jpg) |

---

## Key Features

- **Today (`#today`)** — Animated Dawn / Day / Dusk / Night paper-cut landscape hero with live clock, weather toggle (`clear` / `cloudy` / `rain`), interactive 24-hour Day Dial (live `NOW` / `FREE TIME` countdowns), 3 clickable stat tiles, 5 pastel KPI cards, **60fps drag-and-drop timeline** with ghost slot & floating snapped time badge, live `Busy hours` chart, Pomodoro Focus Timer (`25m` / `50m`), interactive `Needs attention` card (`+3` overflow), `Habits` streak tracker, mood-tinted `How are you today?` card, and `This week` focus bars.
- **Calendar (`#calendar`)** — Month (`42` cells, Nov 30 → Jan 10) and hourly Week views, live category filters, unscheduled task tray, drag-and-drop between days, hover `+` quick-add, double-click to add, distinct Today vs. selected-day highlight, dynamic day agenda, and Event/Task creator with category & time dropdowns.
- **Plans (`#plans`)** — Interactive Mountain Goals SVG with waving flags & hiker, floating Goal detail drawer with vertical milestone timeline & sparkline, `At a glance` rings, `Milestones this year` area/bar chart with hover tooltip, flippable `Trips & events` postcards, draggable `This week` chip board, and inline `Weekly review` tab.
- **Health (`#health`)** — Animated Water bottle (reminder bubble dismisses smoothly on tap, waves/slosh, `Undo`), Gym workout tracker with rest countdown & interactive muscle figure, curve-locked Steps road & 7-day bars, draggable Sleep arc & starry night constellation chart with hover tooltips, interactive `Today's plate`, and meal-linked grocery list.
- **Money (`#money`)** — Interactive spending donut with slice hover & sibling dimming, segmented daily budget bar with 6 color-coded spend chips & locale-safe decimal parsing, 2-column Bills & subscriptions with single-line urgency badge & tilted `PAID` stamp, Savings jars with coin/confetti burst, and 6-month trend showing both spent and budget remaining/over.
- **Family (`#family`)** — Member cards with hover outlines, `Whose turn` chore rotation, birthday cakes that light up on hover, shared `Chores`/`Groceries` lists, organic `Keep in touch` floating bubbles, thirsty potted plants with water droplets, `Who helped most` chart, and spinning Chore wheel.
- **Library (`#library`)** — Tilted 3D `Reading now` cover with progress-linked bookmark ribbon & floating Book drawer, `Reading goal` ring + 24 mini book spines + 14-day bars, 3D flip Spanish flashcard, filterable bookshelf, reorderable reading pile, and 12-week heatmap. Add your own PDFs (kept on your device), read them full screen with progress that logs itself, and delete any book with Undo.
- **Journal (`#journal`)** — Lined notebook `Three good things` card, 30-day Mood sparkline with top-layer hover tooltip, searchable/taggable entries with inline composer, `2026 in pixels` heatmap, and animated SVG `Focus garden`.
- **Shared Shell & Persistence** — Single source of truth for live time (`src/lib/schedule.ts`) syncing Hero, `Day notes` sidebar, and Timeline; desktop rail + mobile bottom bar + spring drawer; Quick Add (`N`), Command Palette (`⌘K`), `Close the day` modal, Dark/Light themes, ambient toasts built from your own data, XP ring, and a demo reset that asks first and can be undone. `Day notes` also holds `Sticky`: a short list of notes and to-dos that belong to no day and stay until you remove them.
- **Your data** — One record per day, so yesterday stays yesterday. Works without an account, saved in the browser. Optional Google sign-in (Firebase) keeps the same planner on every device, works offline, and only the owner can read it (`firestore.rules`). Download or restore a backup at any time.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :---: | :--- |
| `N` | Open Quick Add modal |
| `⌘K` / `Ctrl+K` | Open Command Palette |
| `Esc` | Close active modal or drawer |

---

---

## Architecture

```mermaid
flowchart LR
    U["User"] --> UI["Next.js 15 App Router (8 Views)"]
    UI --> M["Framer Motion (60fps Drag & Drop)"]
    UI --> LS["Local Persistence (Offline-First)"]
    UI -. "Optional Sync" .-> AUTH["Auth & Cloud Sync"]
```

## Getting Started

```bash
git clone https://github.com/himanshudev28/dayfold.git
cd dayfold
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

<details>
<summary><b>Verification scripts & optional cloud sync</b></summary>

### Verification Scripts

```bash
npx tsc --noEmit # TypeScript typecheck
npm run lint     # ESLint
npm test         # Unit tests, including a multi-device sync simulation
npm run test:rules # Privacy rules, on the local Firestore emulator (needs Java)
npm run build    # Production build
npm run start    # Serve production build
npm run test:e2e # Browser tests; set E2E_URL to the running app, e.g. http://localhost:3000
```

### Sign-in and sync (optional)

Without these the app runs in this browser only. Create a Firebase project with Google sign-in and Firestore, publish `firestore.rules`, and put the web app's settings in `.env.local`:

```bash
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
```

---

</details>

<details>
<summary><b>Tech stack & repository documentation</b></summary>

### Tech Stack
- **Next.js 15** (App Router) · **React 19** · **TypeScript**
- **Tailwind CSS v4**
- **Framer Motion**
- **Firebase** Authentication & Cloud Firestore (optional sign-in and sync)
- **Vitest** & **Playwright** for tests
- **Lucide React** icons
- **Geist** & **Instrument Serif** via `next/font/google`

---

### Documentation
- [`WEBSITE_ANALYSIS.md`](WEBSITE_ANALYSIS.md) — Discovered routes, layout hierarchy, fonts, CSS tokens, assets, and keyframes.
- [`CLAUDE_SCREENSHOT_AUDIT.md`](CLAUDE_SCREENSHOT_AUDIT.md) — Side-by-side audit notes and fixes across all views.
- [`VISUAL_COMPARISON.md`](VISUAL_COMPARISON.md) — Automated Playwright + `pixelmatch` comparisons.
- [`CLONE_PROGRESS.md`](CLONE_PROGRESS.md) — Phase-by-phase build & verification checklist.

---

*Inspired by [smartduke.studio/demo/day-planner](https://smartduke.studio/demo/day-planner). Built for demonstration and learning.*

</details>

---

<div align="center">

Built by **[Himanshu Singh](https://github.com/himanshudev28)** · [Open Dayfold](https://dayfold-nine.vercel.app)

</div>
