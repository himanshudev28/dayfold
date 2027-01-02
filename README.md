# Dayfold

Your day on one calm screen. Dayfold is a day planner that brings your schedule, to-dos, goals, health, practice, money, family, books and journal together.

**Live: [dayfold-nine.vercel.app](https://dayfold-nine.vercel.app)**

It opens with a sample day. No account is needed, and what you change is saved in your browser.

![Today in the light theme](docs/screenshots/today.jpg)

![Today in the dark theme](docs/screenshots/today-dark.jpg)

## Pages

| Page | What is on it |
| --- | --- |
| Today | A box to type things into in plain words, quick tiles, "Your day" in morning, afternoon and evening with Plan my day and Running late, today's list, a focus timer, Needs attention, habits, mood and the week |
| Calendar | Month and week views, and bringing in a calendar (`.ics`) file |
| Plans | Goals with milestones, trips and events, this week's plans and weekly reviews |
| Health | Water, gym, steps, sleep and meals |
| Practice | Yoga, Gym and Home workout routines with pictures and a guided player |
| Money | Budget, daily spending, bills and subscriptions, savings jars and six months of history, in rupees |
| Family | Family members, whose turn it is, birthdays, shared lists, people to keep in touch with and plants |
| Library | The book you are reading, a reading goal, language flashcards and your shelf, with your own PDFs |
| Journal | Three good things, mood over time, searchable entries, the year in pixels and a focus garden |
| Settings | Your name and photo, theme and accent colour, which pages and Today cards show, planning hours, reminders, notifications, backup and app install |

The sample content is yours to change: add, edit and remove your own items on each page. A side panel called Day notes shows what is coming up, with sticky notes and to-dos that stay until you remove them.

Each page has its own cut-paper scenery banner that follows the time of day.

### Today

| Your day | Needs attention, habits, mood and week |
| :---: | :---: |
| ![Your day](docs/screenshots/timeline-drag.jpg) | ![Needs attention, habits, mood and week](docs/screenshots/needs-mood.jpg) |

### Calendar and Plans

| Calendar | Goals |
| :---: | :---: |
| ![Calendar](docs/screenshots/calendar.jpg) | ![Goals](docs/screenshots/plans.jpg) |

| This week | Weekly reviews |
| :---: | :---: |
| ![This week](docs/screenshots/plans-week.jpg) | ![Weekly reviews](docs/screenshots/plans-review.jpg) |

### Health and Practice

| Health | Practice |
| :---: | :---: |
| ![Health](docs/screenshots/health.jpg) | ![Practice](docs/screenshots/practice.jpg) |

### Money and Family

| Money | Family |
| :---: | :---: |
| ![Money](docs/screenshots/money.jpg) | ![Family](docs/screenshots/family.jpg) |

### Library, Journal and Settings

| Library | Journal |
| :---: | :---: |
| ![Library](docs/screenshots/library.jpg) | ![Journal](docs/screenshots/journal.jpg) |

| Settings | On a phone |
| :---: | :---: |
| ![Settings](docs/screenshots/settings.jpg) | <img src="docs/screenshots/today-phone.jpg" alt="Today on a phone" width="300"> |

## Your data

- Works without an account. The planner stays in your browser.
- Optional Google sign-in keeps the same planner on your devices. Only its owner can read it (`firestore.rules`). PDF books stay on the device where you added them.
- Download a backup, or restore one, in Settings.
- Install it as an app from Settings. It opens without internet.
- Phone alerts are optional and need a one-time setup by whoever hosts the app.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `N` | Quick add |
| `⌘K` / `Ctrl+K` | Search and commands |
| `Esc` | Close a window or drawer |
| Arrow keys on a block in Your day | Move it |
| `Enter` or `Space` on a block | Open it |
| `Delete` or `Backspace` on a block | Remove it |
| `Space`, `←`, `→` in the practice player | Pause or resume, go back, go on |
| Arrow keys or `Page Up` / `Page Down` in the PDF reader | Turn the page |

## Getting started

```bash
git clone https://github.com/himanshudev28/dayfold.git
cd dayfold
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Sign-in, sync and phone alerts (optional)

Copy `.env.example` to `.env.local`. For sign-in and sync, create a Firebase project with Google sign-in and Firestore, publish `firestore.rules` and fill in the four Firebase values. For phone alerts, follow [docs/PHONE-ALERTS.md](docs/PHONE-ALERTS.md).

### Tests and builds

```bash
npx tsc --noEmit           # type check
npm run lint               # ESLint
npm test                   # unit tests
npm run test:rules         # Firestore privacy rules on the local emulator (needs Java)
npm run build              # production build
npm run start              # serve the production build
npm run test:e2e           # browser tests against a running app: E2E_URL=http://localhost:3000
npm run e2e:signedin:serve # build and serve the app for the signed-in browser tests
npm run test:e2e:signedin  # signed-in browser tests, while the line above is running
```

To take the pictures in this file again, start the app and run `node scripts/screenshots.mjs http://localhost:3000` (needs Google Chrome).

## Built with

- Next.js 15 (App Router), React 19, TypeScript
- Tailwind CSS 4 and Framer Motion
- Firebase Authentication and Cloud Firestore (optional)
- PDF.js, Web Push and Lucide icons
- Vitest and Playwright

## Documentation

- [Before and after a release](docs/RELEASE.md)
- [Turn on phone alerts](docs/PHONE-ALERTS.md)
