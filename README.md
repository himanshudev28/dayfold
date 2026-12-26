# Day Planner Clone (`smartduke.studio/demo/day-planner`)

A faithful Next.js App Router + TypeScript + Tailwind CSS v4 recreation of **Day Planner — your day on one calm screen** with all 8 hash-routed views, dark/light themes, local persistence, modals, and animated inline SVG illustrations.

## Implemented Views & Features

1. **Today (`#today`)** — Animated Dawn/Day/Dusk/Night SVG hero landscape with live clock, weather toggle, 24-hour Day Dial, 3 glassmorphic stat tiles, 5 pastel action cards, scrollable timeline with busy-hours chart, task list with Top Three stars & subtasks, working Pomodoro Focus Timer (`25m` / `50m`), Needs Attention actions, Habits streak tracker, Mood selector, and This Week focus chart.
2. **Calendar (`#calendar`)** — Month/Week toggle, colored category filters, unscheduled task tray (click to schedule), December 2026 grid, Today schedule & checklist, Add Event/Task form, Coming Up feed, and monthly stats.
3. **Plans (`#plans`)** — Interactive Mountain Goals SVG with animated climber & waving flags, goal detail panel with milestone checkboxes & `+ New goal`, At a glance rings, Milestones this year chart, Trips & events postcards, This week, and Weekly review tabs.
4. **Health (`#health`)** — Interactive SVG Water Bottle (`+1` glass / `Undo`), Gym workout sets with interactive `THIS WEEK` muscle diagram, Steps lighthouse path & weekly bar chart, Sleep arc & starry night sky chart, interactive Today's Plate SVG, and weekly meals + shared grocery list.
5. **Money (`#money`)** — Interactive December spending donut chart, Today's spend meter & receipt logger, Bills & subscriptions horizontal timeline with `Mark as paid`, 3 interactive SVG savings jars with deposit buttons, and 6-month spending line/area chart.
6. **Family (`#family`)** — 4 family member cards with local portraits, Whose Turn chore rotation (`Pass →`), animated birthday cakes & gift list, Shared lists (`Chores` / `Groceries`), Keep in Touch floating bubbles, interactive potted plants (`Water` / `Two days pass`), Who Helped Most bar chart, and spinning Chore Wheel.
7. **Library (`#library`)** — Reading now 3D cover & page slider (`+10 pages` / `I finished it`), Reading goal ring & 14-day bars, interactive 3D flip Spanish flashcard, filterable illustrated bookshelf, Next up reading pile, and 12-week heatmap.
8. **Journal (`#journal`)** — Three good things lined notebook paper card, 30-day Mood sparkline, searchable/taggable Entries with composer modal, `2026 in pixels` mood heatmap, and animated SVG Focus garden (`Plant a seed`).
9. **Global Shell & Modals** — Desktop icon rail + mobile bottom navigation, collapsible `Day notes` right sidebar / drawer, Quick Add modal (`N`) with natural language parsing, Command Palette (`⌘K`), Close the Day modal, dark/light theme switcher, ambient live toasts, XP/level ring, and `localStorage` persistence.

## Documentation

- [`WEBSITE_ANALYSIS.md`](WEBSITE_ANALYSIS.md) — Discovered routes, layout hierarchy, fonts, exact CSS custom properties, assets, and keyframes.
- [`VISUAL_COMPARISON.md`](VISUAL_COMPARISON.md) — Automated Playwright + `pixelmatch` similarity scores, refinement passes, and honest remaining differences.
- [`CLONE_PROGRESS.md`](CLONE_PROGRESS.md) — Phase-by-phase checklist.

## Installation & Running

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint     # ESLint check
npx tsc --noEmit # TypeScript check
npm run build    # Production build
npm run start    # Serve production build
```

## Tech Stack

- Next.js 15 (App Router)
- React 19 & TypeScript
- Tailwind CSS v4
- `lucide-react` icons
- `framer-motion` & `gsap` (available dependencies)
- `Geist` & `Instrument Serif` via `next/font/google`
