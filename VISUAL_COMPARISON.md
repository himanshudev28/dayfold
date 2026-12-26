# VISUAL_COMPARISON.md

Automated Playwright + `pixelmatch` comparison (`threshold: 0.14`, `deviceScaleFactor: 1`) between:
- **Reference**: `https://smartduke.studio/demo/day-planner#today`
- **Local Clone**: `http://localhost:3100`

Archived screenshots:
- `screenshots/original/` — 56 reference screenshots (all 8 views light & dark, top/mid/bot, all 4 hero scenes, Calendar Week, Plans Trips/This week/Weekly review, Close the day modal, 7 viewports)
- `screenshots/clone/` — 36 local clone screenshots

## Final Verified Matrix (`1440×900`)

### Light Mode (All 8 Views)
| View | Initial Pass | Final Pass | Change |
|---|---:|---:|---:|
| `#today` | 74.47% | **82.51%** | **+8.04%** |
| `#calendar` | 96.06% | **96.18%** | +0.12% |
| `#plans` | 87.19% | **90.36%** | **+3.17%** |
| `#health` | 93.92% | **94.02%** | +0.10% |
| `#money` | 94.77% | **94.89%** | +0.12% |
| `#family` | 93.76% | **93.89%** | +0.13% |
| `#library` | 84.37% | **85.90%** | **+1.53%** |
| `#journal` | 96.03% | **96.16%** | +0.13% |

### Dark Mode (All 8 Views)
| View | Similarity |
|---|---:|
| `#today` | **81.88%** *(up from 70.72%, **+11.16%**)* |
| `#calendar` | **94.17%** |
| `#plans` | **89.68%** |
| `#health` | **90.71%** |
| `#money` | **94.47%** |
| `#family` | **89.90%** |
| `#library` | **86.26%** |
| `#journal` | **95.11%** |

### Hero Scenes, Sub-Views & Modals
| Screen | Similarity |
|---|---:|
| `Plans` → `This week` (7-day wave planner) | **96.45%** |
| `Calendar` → `Week` (hourly grid + ALL DAY row) | **95.45%** |
| `Weekly review` 5-step wizard modal | **92.56%** *(up from 33.79% after portal fix, **+58.77%**)* |
| `Plans` → `Trips & events` (3D flip postcards) | **88.33%** |
| Command Palette (`⌘K`) | **85.79%** |
| Hero Scene: `Night` | **85.01%** |
| Hero Scene: `Dusk` | **84.46%** |
| Hero Scene: `Dawn` | **83.25%** |
| Quick Add Modal (`N`) | **71.97%** |

### Responsive Viewport Matrix (`#today`)
All 7 required viewports pass with **zero horizontal overflow**:
`1920×1080` (`false`), `1440×900` (`false`), `1280×800` (`false`), `1024×768` (`false`), `768×1024` (`false`), `390×844` (`false`), `375×812` (`false`).

## E2E Functional Verification (`scripts/full-verify.mjs`)
- `quickAddExpenseLogged`: **PASS** (`Matcha $5.50` parsed via Quick Add NLP and logged in Money)
- `libraryLoaded`: **PASS** (`The Lantern Keeper` cover & shelf verified)
- `journalEntryCreated`: **PASS** (`E2E Test Note` saved and rendered in Journal entries)
- `resetClearedEntry`: **PASS** (`Reset demo day` cleanly resets state)
- Water increment live sync (`3 / 8 glasses -> 4 / 8 glasses`): **PASS**
- Console errors: **`0`** | Broken images: **`0`**
- `npx tsc --noEmit`, `npm run lint`, `npm run build`: **ALL PASS**

## Key Bugs Found & Fixed Across Refinement Passes
1. **React hydration error `#418`**: Fixed live clock mismatch via `suppressHydrationWarning`.
2. **Dark-mode hero contrast bug**: Added `.dl-light` scoping to `HeroScene` so `Close the day` and active scene toggle remain crisp white in dark mode.
3. **Dark-mode rail tooltip contrast bug**: Changed tooltip text color from `text-white` to `text-[var(--dl-bg)]` so hovered icon labels remain readable in dark mode.
4. **`WeeklyReviewModal` clipping bug**: Rendered via `createPortal(..., document.body)` with `Escape`-to-close so the modal covers the entire viewport instead of clipping inside `PlansView`.
5. **Hero paper-cut geometry & dial sync**: Upgraded `HeroScene` to `viewBox="0 0 1396 640"` with upward `<feDropShadow>` paper-cut hills, mouse parallax, concentric sun, and scene-synced active blocks inside the 24h Day Dial (`Morning run`, `Deep work`, `Yoga`, `Read + wind down`).
6. **Sub-view & chart fidelity**: Added hourly `Calendar` Week view, drag-and-drop unscheduled tray, 3D-flippable illustrated `Trips & events` postcards, cumulative line overlay on `Milestones this year`, 7-day `This week` planner, theme-aware Health water bottle glass, interactive Bed/Wake controls, smooth cubic bezier charts (`Six months of spending` & `Mood, last 30 days`), drag-to-reorder reading queue, and animated landscape `Close the day` modal.

## Honest Remaining Differences
- Strict per-pixel `pixelmatch` scores on `#today`, hero scenes, and `Trips & events` remain between **82% and 96.45%** rather than 98% due to animated clouds/birds/sun rays/windmill, live ticking clock seconds, minor hand-authored SVG curve differences in custom illustrations, and the night-scene moon crescent cutout resting over a radial glow.
