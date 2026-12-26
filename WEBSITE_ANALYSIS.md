# WEBSITE_ANALYSIS.md — Day Planner (`https://smartduke.studio/demo/day-planner#today`)

## 1. Overview & Scope

- **Target URL**: `https://smartduke.studio/demo/day-planner#today`
- **Page Title**: `Day Planner — your day on one calm screen`
- **Description**: `A personal day planner: timeline, top three, focus timer, habits and notes.`
- **Architecture**: Single-page Next.js App Router app with hash-based view routing (`#today`, `#calendar`, `#plans`, `#health`, `#money`, `#family`, `#library`, `#journal`), local client-side state persisted in `localStorage` (`planner_family_v1` plus full planner state persistence in our clone).
- **Zero external API dependencies**: All data is local/client-side mock data with realistic demo timestamps and interactive state updates, including live clock, simulated ambient notifications ("Steps synced +184 steps from your walk", "Kiki ticked a chore"), and animated SVG illustrations.
- **No console errors** observed on target site.

---

## 2. Layout Architecture & Shell

Three-column calm workspace shell (`.dl`, `data-theme="light" | "dark"`):

1. **Left Icon Rail (Desktop `md+`, fixed ~84px width, `background: var(--dl-surface)`)**:
   - Top primary circular Quick Add button (`44×44px`, `rounded-full`, `var(--dl-primary)` `#3451e8`, white `+` icon, shortcut `N`).
   - Search / Command Palette button (`44×44px`, `rounded-2xl`, shortcut `⌘K`).
   - 8 Hash-routed View Nav items (`44×44px`, `rounded-2xl`, hover tooltip pill on right with `var(--dl-ink)` bg & white text):
     1. `Today` (`#today`) — Home icon
     2. `Calendar` (`#calendar`) — Calendar icon
     3. `Plans` (`#plans`) — Mountain icon
     4. `Health` (`#health`) — Heart pulse icon
     5. `Money` (`#money`) — Wallet icon
     6. `Family` (`#family`) — Users icon
     7. `Library` (`#library`) — BookOpen icon
     8. `Journal` (`#journal`) — PenLine icon
   - Bottom utility cluster:
     - Dark/Light mode toggle button (`Moon` / `Sun`, toggles `data-theme="dark" | "light"`).
     - Reset demo day button (`RotateCcw`).
     - Level / XP progress ring badge (`15` inside circular arc ring).
2. **Center Main Scrollable Canvas (`flex-1`, `min-w-0`, `overflow-y-auto`, `dl-scroll`, `bg: var(--dl-bg)`)**:
   - Renders active view with generous padding (`p-4 md:p-6`), max-width grid cards, `22px` border radius (`--dl-radius`).
   - Responsive padding bottom (`pb-24 md:pb-10`) to clear mobile bottom nav bar.
3. **Right Sticky Sidebar — `Day notes` (`~354–370px` width on `xl+`, drawer/sheet triggered by floating `Notes` pill button on `<1280px`)**:
   - Header: Gradient violet/indigo rounded icon badge + `Day notes` (`Instrument Serif`, 20px) + subtitle `Up next · thoughts · saved on this device` + collapse toggle button.
   - `Coming up next.` (`Instrument Serif` heading, italic `next.`) — 3 color-coded live cards (`Deep work: pitch deck` with red `Now` pill, `Design review` with `1h 36m`, `Lunch with Ana` with `3h 6m`).
   - `NOTES` — timestamped quick notes list card (`08:12`, `08:40`, `09:05`).
   - `TODAY SO FAR` — 4 mini radial progress ring cards (`3/8 Water`, `4.3k Steps`, `2/6 Focus`, `0/6 Habits`).
   - `TOMORROW` — upcoming tomorrow schedule preview.
   - Sticky bottom input bar: `Jot a note…` with circular send button.
4. **Mobile Bottom Navigation (`<768px`)**:
   - Fixed bottom bar displaying all 8 view icons + short `9px` labels.
   - Floating `+` Quick Add FAB and floating purple `Notes` pill button above the bottom bar.
5. **Global Floating Toast**:
   - Bottom-left subtle live toast card (e.g., `Steps synced · +184 steps from your walk` / `Kiki ticked a chore · Dishes done. One less for tonight.`) with icon badge and dismiss/live dot.

---

## 3. Typography & Design Tokens

### Fonts
- **UI Sans**: `Geist` (variable `100 900`, loaded via `next/font/google`) — `--font-dl`
- **Display Serif**: `Instrument Serif` (`400`, normal & italic, loaded via `next/font/google`) — `--font-dl-display`
- Body base: `14px`, `line-height: 1.5` (`21px`), `font-weight: 400`.
- Display titles (`.dl-label` / page `h1`): `Instrument Serif`, tight tracking `-0.01em` / `-0.02em`.
- Eyebrow labels (`.dl-eyebrow`): `10.5px`, `font-weight: 600`, `uppercase`, `letter-spacing: 0.16em`, `color: var(--dl-ink-3)`.

### Exact CSS Custom Properties — Light Mode (`.dl`)
| Token | Value |
|---|---|
| `--dl-bg` | `#f2f4fa` |
| `--dl-surface` | `#fff` |
| `--dl-surface-2` | `#f7f8fc` |
| `--dl-ink` | `#0e1530` |
| `--dl-ink-2` | `#4a5272` |
| `--dl-ink-3` | `#8a91ab` |
| `--dl-line` | `#e4e7f1` |
| `--dl-line-2` | `#cfd5e6` |
| `--dl-hover-line` | `#d9def0` |
| `--dl-primary` | `#3451e8` |
| `--dl-primary-2` | `#2238c2` |
| `--dl-primary-soft` | `#e8ecff` |
| `--dl-ai` | `linear-gradient(135deg, #3451e8 0%, #7c5cff 60%, #c55cf5 100%)` |
| `--dl-coral` / soft | `#e5486a` / `#ffe8ee` |
| `--dl-mint` / soft | `#0e9f6e` / `#e0f6ec` |
| `--dl-amber` / soft | `#d48a00` / `#fff3d1` |
| `--dl-sky` / soft | `#1d8fe1` / `#e3f1ff` |
| `--dl-gold` | `#ffc53d` |
| `--p-sky` / `--p-peach` / `--p-lavender` / `--p-sage` / `--p-sand` / `--p-rose` / `--p-mist` | `#e3f0ff` / `#ffe9ef` / `#eeeaff` / `#ddf5ea` / `#fff4d4` / `#ffe6f0` / `#edf1f8` |
| `--dl-radius` | `22px` |
| `--dl-shadow` | `0 1px 2px #0e15300a, 0 16px 36px -22px #0e153038` |
| `--dl-tone-blue/violet/coral/green/sky/sun/pink/ink` | `#3451e8` / `#7c5cff` / `#e5486a` / `#0e9f6e` / `#1d8fe1` / `#d48a00` / `#e0559b` / `#0e1530` |

### Exact CSS Custom Properties — Dark Mode (`.dl[data-theme="dark"]`)
| Token | Value |
|---|---|
| `--dl-bg` | `#0b0f1e` |
| `--dl-surface` | `#141a2e` |
| `--dl-surface-2` | `#1b2239` |
| `--dl-ink` | `#eef1fb` |
| `--dl-ink-2` | `#b4bcd8` |
| `--dl-ink-3` | `#8790b0` |
| `--dl-line` | `#262f4b` |
| `--dl-line-2` | `#3a4568` |
| `--dl-raised` | `#303b60` |
| `--dl-primary` / `primary-2` / `soft` | `#5f78ff` / `#8a9dff` / `#222c58` |
| `--dl-coral` / soft | `#ff7390` / `#3a1f30` |
| `--dl-mint` / soft | `#22b883` / `#14352f` |
| `--dl-amber` / soft | `#f0ae35` / `#392d18` |
| `--dl-sky` / soft | `#4aaef5` / `#15304c` |
| `--p-sky/peach/lavender/sage/sand/rose/mist` | `#15304c` / `#3a1f30` / `#2a2453` / `#14352f` / `#392d18` / `#3a1f38` / `#1b2239` |
| `--dl-shadow` | `0 1px 2px #0000004d, 0 18px 36px -24px #000c` |

---

## 4. Assets

11 raster assets discovered across all 8 views:
- Book covers (`/covers/`): `lantern-keeper.webp`, `cartographers-daughter.webp`, `paper-moons.webp`, `small-rooms.webp`, `atlas-of-small-things.webp`, `field-notes-on-joy.webp`
- Family avatars (`/family/`): `maya.webp`, `arjun.webp`, `kiki.webp`, `rosa.webp`
- Favicon: `/fav-sd.png`

All other graphics (hero landscape, 24h day dial, mountain goals climber, water bottle, body muscle map, lighthouse walk path, sleep arc & night sky, today's plate, mason savings jars, birthday cakes, potted plants, chore wheel, bookshelf spines, focus garden & butterfly) are rich animated inline SVGs.

---

## 5. Views & Sections Inventory

### 1. `#today` — Today (`scrollHeight: 2633px`)
- **Illustrated Hero Banner**: Live dot `LIVE · SAT 26 DEC`, `Good morning, Maya.` (`Instrument Serif` italic `Maya.`), live clock + weather pill (`09:54:42 · 14° clear`, clickable to cycle weather), animated landscape SVG (hills, sun/moon, clouds, birds, hot air balloon, windmill, trees), circular 24-hour day dial with colored schedule arcs and active block readout (`NOW · Deep work: pitch deck · 1h 6m left · until 11:00`), 3 glassmorphic stat tiles (`LEFT 6/8`, `FOCUS 2/6`, `HABITS 0/6`), `Close the day` white pill button, and 4 time-of-day scene buttons (`Dawn`, `Day`, `Dusk`, `Night`).
- **5 Pastel Action/KPI Cards**: `Water` (`3/8 glasses`, `+` button), `Steps` (`4280/8k`), `Reading` (`44% p. 142/320`, book cover, `+10` pill), `Left today` (`$42 of $60`), `Coming up` (`15d to Goa`, `Ana in 3d`).
- **Your day Timeline Card**: Horizontal scrollable 06:00–23:00 schedule with colored block pills, current time vertical red line & pill badge, draggable/clickable blocks, `NOW` indicator, `BUSY HOURS` mini bar chart with hover tooltips, and bottom 4 summary pills (`Planned 8h 45m`, `Free time 7h 15m`, `Done so far 45m`, `Left today 6 blocks`).
- **Today's list + Focus timer (2-col grid)**:
  - `Today's list`: Progress bar + `%`, inline add-task input + `Add` button, `TOP THREE` starred tasks with subtasks & expand toggles, `LATER TODAY` tasks.
  - `Focus timer`: `25 min sprint` / `50 min deep` segmented pill, circular tick dial showing countdown (`25:00`), task selector dropdown, 6 session dot indicators, `Start session` green pill button + reset button.
- **Needs attention + Habits (2-col grid)**:
  - `Needs attention`: Actionable items from Money/Family/Plans (`Water Monty`, `Water Fernanda`, `Electricity · $64`, `Book the boiler service`, `Ana's birthday · turns 34`) with quick-action buttons (`Watered`, `Mark as paid`, `Done`) and links to `#family`/`#money`.
  - `Habits`: 6 habit cards (`Water`, `Read`, `Move`, `Breathe`, `Journal`, etc.) with streak flames and M-T-W-T-F-S-S toggle circles.
- **How are you today? + This week (2-col grid)**:
  - `How are you today?`: 5 mood signal-bar buttons (`Rough`, `Low`, `Okay`, `Good`, `Great`), `Journal ↗` link, `LAST SEVEN DAYS` bar preview.
  - `This week`: `18.6h of focus · 3.1h a day` bar chart (Mon–Sun).

### 2. `#calendar` — Calendar (`scrollHeight: 2407px`)
- Header: `CALENDAR`, `Every date, one place.`, subtitle, `Month` / `Week` segmented toggle, `Today` button, `Weekly review` primary button.
- Month navigation (`<` `>` `December 2026`) + colored category filter pills (`Work 6`, `Me 13`, `Family 4`, `Health 2`, `Money 9`, `Trips 1`).
- `To schedule` pill tray (draggable onto calendar days).
- Full Mon–Sun calendar grid with colored event/bill/task/birthday chips and `+12 more` overflow.
- Lower 2-col: `Today` (schedule + to-do checklist) | `Add to today` (Event/Task toggle form) + `Coming up` (next 8 items) + `DECEMBER AT A GLANCE` stats (`Events 35`, `Busiest 26`, `Free eves 20`).

### 3. `#plans` — Plans (`scrollHeight: 1164px`)
- Header: `PLANS`, `Your year, step by step`, `Weekly review` + `Goa trip in 15 days` buttons.
- Sub-tabs: `Goals 4`, `Trips & events 3`, `This week`, `Weekly review`.
- Interactive Mountain SVG hero card with animated hiker & waving flags (`Half marathon 60%`, `First draft 40%`, `Bali fund 67%`, `Spanish 25%`) + right goal detail panel (`+ New goal`, milestone checkboxes, progress bar).
- Lower 2-col: `At a glance` goal progress rings | `Milestones this year` monthly bar + cumulative line chart.
- Additional tab views: `Trips & events` postcard cards with animated waves/clouds, `This week` planner, `Weekly review` summary.

### 4. `#health` — Health (`scrollHeight: 1993px`)
- Header: `HEALTH`, `Look after you, today`, 4 compact rings (`3/8`, `4.3k`, `4/14`, `7.5h`) + `52% of today's rings` box.
- Row 1 (1:2 split): `Water` interactive SVG bottle (`750 ml`, animated wave level, `Undo`, 8 droplet toggles) | `Gym` workout checklist (`Push-ups`, `Dumbbell press`, `Bent-over row`, `Plank`, `Goblet squat`) with circular set toggles + interactive `THIS WEEK` SVG muscle diagram (`Shoulders`, `Chest`, `Arms`, `Core`, `Upper back`, `Legs`).
- Row 2 (2-col): `Steps` animated walking path to lighthouse + Mon–Sun bar chart (`Log a walk`) | `Sleep` draggable Bed/Wake 24h arc dial + `Last 7 nights` starry night sky SVG chart.
- Row 3 (2-col): `Today's plate` interactive segmented plate SVG (Vegetables, Protein, Grains, Fruit) | `This week's meals` Mon–Thu meal pills + 2-column shared grocery checklist.

### 5. `#money` — Money (`scrollHeight: 2088px`)
- Header: `MONEY`, `Every coin, calmly counted.`, `69% of all goals saved · Next bill: Electricity, in 1d` pill.
- Row 1 (2-col): `Where December went` interactive SVG donut chart + category breakdown (`Home $640`, `Food $425`, `Fun $210`, `Shopping $180`, `Transport $140`, `Health $89`) + 3 mini stat cards | `Today's spend` green budget meter (`$41` left, `30% used`), quick expense form (`$0.00`, `What was it?`, category pills, `Log`), and `RECEIPTS` list.
- Row 2: `Bills & subscriptions` horizontal day strip timeline + bill cards (`Electricity`, `Rent`, `Gym`, `Cloud storage`, `Internet`, `Phone`, `Spotify`) with `Mark as paid` buttons.
- Row 3: 3 interactive savings jar cards (`Bali trip 67%`, `New laptop 36%`, `Rainy-day fund 82%`) with SVG mason jars, floating coins, liquid levels, and `+$25` / `+$100` / `+$350` deposit buttons.
- Row 4: `Six months of spending` smooth SVG area/line chart with dashed red `$2,400` budget line.

### 6. `#family` — Family (`scrollHeight: 2166px`)
- Header: `FAMILY & HOME`, `Home, together.`, overlapping circular avatar stack.
- Row 1 (2-col): `The family` 4 pastel member cards (`Maya`, `Arjun`, `Kiki`, `Rosa`) + `WHOSE TURN` chore rotation list with `Pass →` buttons | `Birthdays` 3 animated SVG cakes with flickering candle flames on hover (`Ana`, `Kiki`, `Rosa`) + `Gift ideas for Ana` checklist.
- Row 2 (2-col): `Shared lists` (`Chores` / `Groceries` toggle, add input with avatar, checkable list) | `Keep in touch` floating contact bubbles sized by days since last call (`Mum`, `Leo`, `Sam`, `Uncle Ravi`, `Priya`) + `Skip 3 days ahead`.
- Row 3: `Plants` 4 interactive SVG potted plants (`Monty`, `Spike`, `Fernanda`, `Sly`) with water droplets/thirsty states + `Two days pass`.
- Row 4 (2-col): `Who helped most` avatar bar chart (`Maya 7`, `Arjun 5`, `Kiki 4`, `Rosa 6`) | `Chore wheel` interactive spinning SVG prize wheel (`Spin` button).

### 7. `#library` — Library (`scrollHeight: 1895px`)
- Header: `LIBRARY`, `Reading & learning`, KPI pills (`22/24 Books read`, `17 Spanish streak`).
- Row 1 (2-col): `Reading now` 3D book cover (`The Lantern Keeper`), progress slider, `+10 pages`, `I finished it` | `Reading goal` radial ring (`22 of 24 books`) + 14-day pages bar chart.
- Row 2: `Spanish` interactive flip flashcard (`“The library is open until nine.”` ↔ `La biblioteca está abierta hasta las nueve.`), `Again` / `Got it`, weekly streak flames.
- Row 3: `Your shelf` filter pills (`All 14`, `Read 8`, `Reading 1`, `Want 5`) + illustrated bookshelf SVG where spines pop up on hover and open detail sheet on click.
- Row 4 (2-col): `Next up` draggable/reorderable reading queue with covers + `Start` buttons + summary stats | `Last 12 weeks` contribution heatmap grid + `Best day`, `Days read`, `Average` cards.

### 8. `#journal` — Journal (`scrollHeight: 2366px`)
- Header: `JOURNAL`, `Notes to future you`, `0 day gratitude streak` pill.
- Row 1 (2-col): `Three good things` lined notebook paper card with margin line, `< Today >` switcher, 3 inputs, `Keep these` | `Mood, last 30 days` curved SVG sparkline chart with `Average 3.4` and `Good days 10`.
- Row 2: `Entries` search input, `#tag` filter chips, `Write` button (opens composer modal), 2-column entry grid with mood badges & tags.
- Row 3: `2026 in pixels` 12-month × 31-day colored mood heatmap with legend (`Rough`, `Low`, `Okay`, `Good`, `Great`).
- Row 4: `Focus garden` interactive SVG garden with animated swaying flowers, sun, butterfly, day counts, and `Plant a seed` button.

### Modals & Overlays
- **Quick Add (`N` / `+` button)**: Category chips (`Auto`, `Task`, `Event`, `Habit`, `Expense`, `Note`, `Health`, `Reading`, `Goal`, `Mood`), natural-language parser input (`Try "Call mum tomorrow at 6" or "Coffee $4.50"`), `Add →` button, and clickable `TRY ONE` suggestion pills.
- **Command Palette (`⌘K` / Search button)**: Search box + `GO TO` all 8 views + `DO` quick actions (`Close the day`, `Toggle dark mode`, `Start focus session`, `Log water`, `Reset demo day`, etc.) with keyboard navigation.
- **Close the day / Weekly review / Block inspector / Book detail modal**: Interactive modals triggered from respective buttons.

---

## 6. Keyframe Animations

All custom keyframes extracted from stylesheets:
- Hero/Today: `dl-in`, `dl-pulse`, `dl-drift`, `dl-drift-a`, `dl-drift-b`, `dl-fly`, `dl-rain`, `dl-twinkle`, `dl-bob`, `dl-burst`, `dl-word`, `dl-wiggle`, `dl-pop`, `dl-float`, `dl-hop`, `dl-coin`, `dl-shimmer`, `dl-spark`, `dl-wave`, `dl-spin`, `dl-pedal`, `dl-birds`, `dl-birds2`, `dl-flap`, `dl-bubble`, `dl-snow`, `dl-cloud2`, `dl-balloon`, `dl-rays`, `dl-pulse-ring`, `dl-window`, `dl-live`, `dl-breathe`, `dl-breath`, `dl-sway`, `dl-mill`.
- Plans: `wave` (flag cloth), `bob` (climber), `drift` (clouds), `waves` (ocean), `sway` (palm trees).
- Family: `flicker` (candle flame), `drop` (water droplet), `sway` (plant), `pulse` (thirsty ring), `floaty` (contact bubbles).
- Journal: `sway` / `shake` (flowers), `flutter` / `flap` (butterfly).
- All respect `@media (prefers-reduced-motion: reduce)`.

---

## 7. Implementation Plan (Next.js App Router + TypeScript + Tailwind + Framer Motion)

1. Scaffold Next.js App Router + TypeScript + Tailwind CSS v4 (or v3 compatible clean setup) + `lucide-react` + `framer-motion` + `gsap`.
2. Download the 11 authorized image assets locally into `public/covers/`, `public/family/`, and `public/fav-sd.png`.
3. Configure `app/layout.tsx` with `Geist` and `Instrument_Serif` from `next/font/google` and exact CSS variables & keyframes in `app/globals.css`.
4. Build centralized reactive store (`src/lib/store.tsx`) with `localStorage` persistence, full demo seed state, live clock, ambient toast generator, XP/level system, reset demo day, and natural-language Quick Add parser.
5. Build Shell components (`AppRail`, `MobileNav`, `DayNotesSidebar`, `QuickAddModal`, `CommandPalette`, `CloseDayModal`, `LiveToast`, `SharedCharts`).
6. Build all 8 views as dedicated modular components under `src/components/views/`:
   - `TodayView.tsx` (with animated `HeroScene.tsx` supporting Dawn/Day/Dusk/Night & weather + `DayDial.tsx`)
   - `CalendarView.tsx`
   - `PlansView.tsx`
   - `HealthView.tsx`
   - `MoneyView.tsx`
   - `FamilyView.tsx`
   - `LibraryView.tsx`
   - `JournalView.tsx`
7. Run Playwright visual comparison against all saved reference screenshots at all 7 viewports + dark mode + all 8 views, compute `pixelmatch` similarity scores, fix discrepancies, and verify production build.
