# Screenshot audit: SmartDuke clone vs. live demo

Written by Claude Code Opus #2, 26 Dec 2026. Reference: https://smartduke.studio/demo/day-planner

- **Part 1** lists what still differs in the files Opus #1 owns (Today, Hero, Calendar, Plans, Day notes). I did not edit them.
- **Part 2** lists what I fixed in Health, Money, Family, Library, Journal, the drawers and `globals.css`.
- **Part 3** lists what is left, including changes that need `store.tsx` or `seed.ts`.

**How Part 1 was checked:** your screenshots, then full-page captures of both sites at 1440 px, compared with the code as saved at 12:57 (the last time those files changed). If Opus #1 has saved since, re-check an item before acting on it.

**About `scratch/pw/live-diff/`:** both the `real-*` and `sd-*` pictures show the live site (`sd-today-1-hero.png` greets "Maya"). There are no clone captures in that folder, so comparing the two sets says nothing about the clone.

---

## Part 1. Still different: Today, Hero, Calendar, Plans, Day notes

### Fix first

| # | Where | Problem | Fix |
|---|---|---|---|
| 1 | `HeroScene.tsx:80` | **Hydration error on every page load** (the red "1 Issue" badge in dev). The dial's tick coordinates are unrounded, so server and browser disagree in the last digits, e.g. `259.5522135787314` vs `259.5522135787315`. | Round in the helper: `x: +(cx + r * Math.cos(rad)).toFixed(2)`, same for `y`. |
| 2 | `PlansView.tsx`, `seed.ts` | Bali goal reads **75% (3 of 4)**, blue. Live: **67% (3 of 5)**, sky. This also makes the mountain chip say 50% instead of 47%. | Add the fifth milestone and use tone `sky`. |
| 3 | `PlansView.tsx` | "Milestones this year" totals **42**. Live is **41**. | Monthly bars, Jan to Dec: `2 3 1 4 3 5 2 4 6 3 5 3`. The clone has May 2, Jul 3, Oct 4. |
| 4 | Today, Calendar | Block and category colours differ (table below). | Mostly `seed.ts`. |

### Colours that differ

| Item | Live | Clone |
|---|---|---|
| Yoga | pink | green |
| Read + wind down | ink (navy) | violet |
| Active Day notes card | coral tint | blue tint |
| "Pick up Ana's gift" dot | pink | coral |
| "Kiki's swim class" dot | sky | violet |
| Breathe habit | pink, leaf icon | coral, wind icon |
| Sleep habit | ink, "Sleep by 11 · Lights out", 1d streak | blue, "Sleep · In bed by 23:15", 5d streak |
| Task dots: Send invoice, Reply to Leo, Order printer ink, Outline posts, Water the plants | green, pink, amber, violet, sky | amber, coral, coral, coral, coral |
| Calendar chip counts: Work, Me, Family, Health, Money | 6, 13, 4, 2, 9 | 9, 10, 3, 4, 8 |

### Hero (`bde7c2aa`, `17ee1f74`, `cea71f6a`)

- Scenery is missing: the hot-air balloon, orange, purple and pink round trees, and the small cloud by the dial. The clone has one green tree and part of a red one.
- Live darkens the left side with a scrim, so the greeting reads clearly. The clone's sky is brighter and the text has less contrast.
- The "18" dial label overlaps the windmill. In live the windmill stands in front and the label is hidden by it.
- The three glass tiles are narrower (about 112 px vs. 150 px).
- The clock pill is right-aligned to the card. In live it is centred above the dial.
- Position: the sun sits further right in live, close to the end of "afternoon,".
- Matches: dial labels outside the ring, white past blocks, night arc, NOW centre, scene switch.

### Stat tiles (`c0b2ac76`)

- "Ana in 3d" uses the 🎂 emoji (`TodayView.tsx:867`). Live uses the line cake icon.
- Water uses `Droplets` (`:692`). Live uses the single `Droplet`.
- Live has a second, fainter circle in the bottom-left corner of each tile.
- At about 750 px live shows three columns, with "Coming up" spanning two.

### Your day (`2fbf5146`)

- One hour is about 80 px wide. Live is about 110 px, which is why live truncates "Inbox +…".
- Hour labels are left-aligned at the line. Live centres them over it.
- Past blocks are full colour. Live fades them, in the timeline and in Busy hours.
- The left and right edges are cut hard. Live fades them; use the `.dl-fade-x` class I added.
- Live blocks have a pale circle in the top-right corner.
- The current block has a violet outline. Live's follows the block tone (coral for lunch).
- Hint chip: live is a small grey chip with no border.
- Busy hours: 18 bars with a tinted background. Live has 17 (06 to 22) on white. The 21:00 bar is ink.
- Header icon: `Calendar`. Live uses `CalendarDays`; the same applies to "This week".

### Today's list and Focus timer

- "Later today" rows show a star. Live shows the expand chevron, and the star only appears on hover.
- Stars are solid. Live fills them yellow with a darker outline.
- The progress bar is a blue-violet gradient. Live is solid violet.
- "Add" is dark text. Live greys it until you type.
- The timer dial is about 200 px. Live is about 240 px with a thicker grey ring, no inner fill and no green top tick.
- "Working on" uses the native select arrow (`TodayView.tsx:1231`). Live has a chevron.
- Live splits this row about 5:4. The clone is close to 1:1.

### Needs attention (`99dd2e34`)

- Icon: live uses `BellRing`; Electricity uses the receipt icon with a dollar sign.
- **Correction to an earlier note:** the "+3" chip is right. Live shows it too.

### Habits (`f1ca3be7`)

- Streak numbers are grey. Live uses the habit's tone, with "New" in grey.
- Day markers are wide pills on their own line. Live has small 16 px rounded squares under the name, with a larger icon tile spanning the card height.
- Water shows Friday ticked. Live does not.
- Journal uses a plus icon. Live uses the pen.

### Mood and This week (`1a8c6c2a`, `4ac90c3d`)

- "One tap. It shapes the tip you get back." wraps, because the card is narrower. Live splits this row 1:1.
- "Good" bars are primary blue. Live is sky.
- The header icon is coral. Live is pink. The Journal link is a grey chip without a border.
- "This week" bars: live heights are roughly 58, 70, 35, 83 and 50% for Mon to Fri, with a dashed average line. The clone's are flatter and have no line.

### Calendar (`f0e0260b`, `5c8841aa`, `2cc7a146`, `80442b01`, `1a6229f8`)

- "To schedule" starts with 📦 (`CalendarView.tsx:487`). Live uses the `Inbox` line icon and semibold text.
- Tray items need the six-dot grip, a 12 px rounded rectangle, and their own dot colours: blue, coral, pink, amber, violet, green, violet, sky, coral. The clone's are all blue.
- Event chips have borders. Live's do not.
- Day card: small clock beside the title (`:751`). Live has a blue `CalendarDays` tile. The to-do link sits left-aligned under the checkbox.
- "Add to…": live uses a `Plus` icon in the tile, a `Plus` in the button, and chevron selects (`:914`, `:926`).
- "Coming up": the coral clock tile and the dividers between rows are missing. All eight rows are there.
- "December at a glance": live uses grey tiles with a coloured dot. The clone uses coloured tiles.
- Live splits the lower row about 6:5, and both columns end at the same height.

### Plans (`916ddc15`, `b5b08d62`, `b99a9912`)

- Mountain scene: live has a winding road with a thin dashed centre line, no house, a muted sky with a glow at top right, two clouds, two-tone ground and a teal hill behind. The climber has a blue cap.
- "Weekly review" uses `CheckSquare` (`PlansView.tsx:232`, `:1033`). Live uses `ClipboardCheck`.
- "Open" uses `ArrowUpRight` (`:451`). Live uses the expand arrows (`Maximize2` style).
- Live joins the milestone circles with a vertical line. Rows in "At a glance" have dividers.
- The chart fills only the lower half of its card, and its bars are thin. Live fills the card, with wide bars and a coral gradient on December.
- **Dark theme:** the "% of the way up" chip is unreadable (dark text on dark), and active tabs turn white. Live turns them blue.

### Day notes (`95a57d75`) and the shell

- **Live is a floating panel**: 16 px from the window edges, 28 px corners, shadow. The clone is flush with a border. The left rail differs in the same way (`AppRail.tsx`). This also accounts for the 34 px height difference on every page.
- Times use a monospace font (`DayNotesSidebar.tsx:143`, `:207`). Live uses the normal font, semibold.
- Card accent bars: live is 5 px with a gradient.
- "Inbox + admin" has "· Today's plan" after the time, and there is a "Synced locally" line (`:219`). Live has neither.
- Tomorrow rows are tighter than live (26 px vs. 41 px).
- The note dividers run edge to edge. Live insets them.
- The input footer has a top border. Live has none.
- The mobile overlay is blurred (`:283`). Live is a plain dark layer.
- At 760 px: live has 24 px page padding (clone 16 px) and a taller Notes button (48 px vs. 38 px).

### All three views

- Page width is capped at `max-w-[1040px]`. Live's content is 1132 px. This only shows on wide windows.
- Ticks inside `.dl-check` should use `strokeWidth={3}`.

---

## Part 2. Fixed

All five views match live at 1440 px and 760 px, and in dark theme, apart from the items in Part 3.

### `globals.css`
- Line height 1.5, letter spacing and font smoothing as live. It was a fixed 21 px.
- Buttons, chips, inputs, disabled states and springy hover/press movement.
- Scrollbars hidden as in live; edge fade for horizontal strips.
- Animations for waves, bubbles, stars, call rings, water drops and plant sway.
- White surfaces in dark theme, visible keyboard focus on sliders, and complete reduced-motion rules.

### `Drawers.tsx`
- Shared card kit, so all five views use the same headers, tiles and rolling numbers.
- **Block:** gradient header, editable title, time steppers, checklist with remove, colour swatches.
- **Goal:** progress ring, target date, pace, reorderable milestones, year chart, linked habits, notes.
- **Book:** flush panel, tilted cover, star rating, sliding status pill.
- Exit animations, Escape to close, focus kept inside and returned afterwards.

### `HealthView.tsx`
- Bottle with waves, bubbles and slosh; muscle figure; rest timer.
- Steps road with landmarks and walker in the right places.
- Sleep dial you can drag or move with arrow keys; star chart; plate.
- Meal strip and all 19 groceries.

### `MoneyView.tsx`
- Donut with rounded ends and hover; segmented daily budget bar; receipts.
- Bill strip and rows, PAID stamp, paid bills sink to the end.
- Savings jars with coins and waves; six-month trend with tooltip.

### `FamilyView.tsx`
- Member tiles, animated "Whose turn", birthday cakes that light up, gift ideas.
- Shared lists, call bubbles sized by days since the last call, plants that droop and recover.
- "Who helped most" and a chore wheel that assigns the result.

### `LibraryView.tsx`
- 3D cover with a ribbon that follows progress, goal ring, 14-day bars.
- Spanish flip card, shelf with lift on hover, reorderable pile, 12-week grid.

### `JournalView.tsx`
- Three good things with day navigation; mood line with tooltip; inline composer.
- Search and tags, 2026 in pixels, focus garden.

### Fixed after an independent review
- Changing a book's status no longer resets its page, and only one book can be "reading".
- A book you put down returns to the pile.
- `1,50` is logged as $1.50 (it became $150). `-20` and `12abc3` are refused.
- Goal notes, target date and milestone order now survive a reload.
- `N` and `⌘K` no longer open a window hidden behind a drawer.
- Milestones and the reading pile can be dragged by touch without blocking page scroll.
- The year grid is one Tab stop with arrow keys (it was about 360).

### Checks
- `npx tsc --noEmit`: no errors. `npm run build` was not run, as instructed.
- 19 scripted browser checks of the review fixes pass. Touch dragging was not tested on a real device.
- No "Maya" in any of the seven files. The only matches in `src/` are the internal id `"maya"` in `seed.ts`; the name shown is Himanshu.

---

## Part 3. Remaining differences

### Needs `seed.ts`
- **Himanshu and Arjun show the same photo** (`seed.ts:582` uses `/family/arjun.webp`). `/family/maya.webp` exists but shows a woman, so this needs a new picture.
- Himanshu's role is "Owner"; live says "Mum".
- Rosa's birthday is 65 days away; 66 is correct.
- Authors differ from live: bk3 June Okafor, bk4 Lena Marsh, bk7 Arlo Finch, bk9 Ken Ota, bk10 Rosa Lind, bk12 Ravi Menon, bk14 Ellis Crane.
- Wrong tones or flags for bills, Home spending, Ana's birthday and Goblet squat. The views override these, so they look right.

### Needs `store.tsx`
- No delete for receipts, shared-list items, journal entries or goals. Live has these on hover; the clone leaves the space empty.
- A goal's title and tagline cannot be edited.
- "Reset demo day" does not clear goal notes, target dates, milestone order or linked habits. They are saved under `smartduke_planner_himanshu_v2_goal_details`; `resetDemo` should remove that key, or the fields should move into `PlannerState`.
- `startQueuedBook` should put the previous book back in `bookQueueIds`. The Library view lists it, but it cannot be reordered until then.

### Deliberate
- After "Keep these", live sets today's mood to "Okay" by itself. The clone does not record a mood you didn't choose.
- The trend tooltip flips below the point when there is no room. Live cuts it off.
- In dark theme, live leaves some parts bright white (journal lines, muscle figure). The clone uses the dark colours.
- Opening the journal composer puts the cursor in the title. Live does not.

### Known limits
- "Okay" yellow text has low contrast in light theme. Live is the same.
- Reduced motion is respected in the five views and drawers. The other views and the confetti need `<MotionConfig reducedMotion="user">` at the app root and a check in `ConfettiBurst.tsx`.
