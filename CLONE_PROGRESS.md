# CLONE_PROGRESS.md

Target: `https://smartduke.studio/demo/day-planner#today`

## Phase 1 — Discovery & Analysis
- [x] Inspect live target site via Playwright (Chrome)
- [x] Capture desktop/tablet/mobile reference screenshots (7 viewports)
- [x] Capture all 8 hash views (top/mid/bot), dark mode across all 8 views, all 4 hero scenes, sub-tabs, modals
- [x] Extract exact CSS tokens, fonts (`Geist`, `Instrument Serif`), keyframes, inline SVG metrics, and 11 image assets
- [x] Create `WEBSITE_ANALYSIS.md` and `CLONE_PROGRESS.md`

## Phase 2 — Project Setup & Assets
- [x] Scaffold Next.js 15 App Router + TypeScript + Tailwind v4 + Framer Motion + GSAP + Lucide Icons
- [x] Download all 11 raster assets locally into `public/`
- [x] Configure `globals.css` with exact light/dark tokens and keyframes
- [x] Configure `layout.tsx` with `Geist` and `Instrument Serif`
- [x] Unified reactive client store (`src/lib/store.tsx`) with `localStorage` persistence

## Phase 3 — Shell, Views & Deep Fidelity Upgrades
- [x] Desktop icon rail (dark-mode tooltip fixed), mobile bottom nav, floating `+`/`Notes` pills
- [x] Right sticky `Day notes` sidebar (`370px` exact) / mobile drawer
- [x] Quick Add modal (`N`) with NLP parser, Command Palette (`⌘K`), animated landscape `Close the day` modal, portal-mounted 5-step `WeeklyReviewModal`
- [x] `#today` — Paper-cut SVG hero (`0 0 1396 640`) w/ drop shadows, parallax, concentric sun, scene-synced 24h Day Dial (`Dawn`/`Day`/`Dusk`/`Night`), 5 KPI cards, timeline, busy hours, task list, 25/50m focus timer, attention, habits, mood, weekly focus
- [x] `#calendar` — Month & hourly Week views, drag-and-drop unscheduled tray, category filters, lower schedule/form/coming-up cards
- [x] `#plans` — Mountain SVG w/ flags & climber, cumulative line overlay on Milestones chart, 3D-flippable illustrated `Trips & events` postcards, 7-day `This week` planner, 5-step Weekly Review wizard
- [x] `#health` — Theme-aware Water bottle SVG, Gym sets + Muscle map, Steps lighthouse path, interactive Sleep controls & night sky chart, Today's plate, meals/groceries
- [x] `#money` — Spending donut, daily spend meter & receipts, bills timeline, 3 savings jars, smooth cubic bezier 6-month chart
- [x] `#family` — Family cards, chore rotation, birthday cakes & gifts, shared lists, contact bubbles, potted plants, helper bars, chore wheel
- [x] `#library` — Reading now cover & slider, reading goal ring & 14-day bars, 3D flip Spanish flashcard, filterable bookshelf, drag-to-reorder Next up pile, 12-week heatmap
- [x] `#journal` — Lined gratitude paper, smooth cubic bezier 30-day mood curve, searchable/taggable entries + composer, 2026 in pixels heatmap, animated focus garden

## Phase 4 — Visual Verification & QA
- [x] Full light + dark (all 8 views) + hero scenes + sub-views + modals Playwright verification suite (`scripts/full-verify.mjs`)
- [x] E2E functional checks (all pass) & 7-viewport horizontal overflow check (`false` on all 7)
- [x] `0` console errors, `0` broken images
- [x] `npx tsc --noEmit`, `npm run lint`, and `npm run build` all pass
- [x] Archive 56 original + 36 clone screenshots in `screenshots/` and update `VISUAL_COMPARISON.md`
