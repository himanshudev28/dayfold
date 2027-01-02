<div align="center">

# Dayfold

**Your day on one calm screen: a day planner that brings your schedule, to-dos, goals, health, practice, money, family, books and journal together, on ten calm pages.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-dayfold--nine.vercel.app-3451e8?style=for-the-badge&logo=vercel&logoColor=white)](https://dayfold-nine.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Framer Motion](https://img.shields.io/badge/Framer_Motion-0055FF?style=for-the-badge&logo=framer&logoColor=white)](https://www.framer.com/motion/)

[Live Demo](https://dayfold-nine.vercel.app) · [Preview](#preview) · [Pages](#pages) · [Your data](#your-data) · [Architecture](#architecture) · [Getting Started](#getting-started)

</div>

---

It opens with a sample day. No account is needed, and what you change is saved in your browser.

## Preview

### Light theme
![Today in the light theme](docs/screenshots/today.jpg)

### Dark theme
![Today in the dark theme](docs/screenshots/today-dark.jpg)

---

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

---

## Your data

- Works without an account. The planner stays in your browser.
- Optional Google sign-in keeps the same planner on your devices. Only its owner can read it (`firestore.rules`). PDF books stay on the device where you added them.
- Download a backup, or restore one, in Settings.
- Install it as an app from Settings. It opens without internet.
- Phone alerts are optional and need a one-time setup by whoever hosts the app.

---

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

---

## Architecture

```mermaid
flowchart LR
    U["You"] --> UI["Next.js 15 App Router (ten pages)"]
    UI --> M["Framer Motion (drag and drop, scenery)"]
    UI --> LS["Saved in the browser (works offline)"]
    UI -. "Optional" .-> AUTH["Google sign-in and Firestore sync"]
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
<summary><b>Tests, builds and optional cloud sync</b></summary>

### Tests and builds

```bash
npx tsc --noEmit           # type check
npm run lint               # ESLint
npm test                   # unit tests, including a multi-device sync simulation
npm run test:rules         # Firestore privacy rules on the local emulator (needs Java)
npm run build              # production build
npm run start              # serve the production build
npm run test:e2e           # browser tests against a running app: E2E_URL=http://localhost:3000
npm run e2e:signedin:serve # build and serve the app for the signed-in browser tests
npm run test:e2e:signedin  # signed-in browser tests, while the line above is running
```

To take the pictures in this file again, start the app and run `node scripts/screenshots.mjs http://localhost:3000` (needs Google Chrome).

### Sign-in, sync and phone alerts (optional)

Without these the app runs in this browser only. Copy `.env.example` to `.env.local`. For sign-in and sync, create a Firebase project with Google sign-in and Firestore, publish `firestore.rules` and fill in the four Firebase values:

```bash
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
```

For phone alerts, follow [docs/PHONE-ALERTS.md](docs/PHONE-ALERTS.md).

</details>

<details>
<summary><b>Tech stack and repository documentation</b></summary>

### Tech stack
- **Next.js 15** (App Router) · **React 19** · **TypeScript**
- **Tailwind CSS v4** and **Framer Motion**
- **Firebase** Authentication and Cloud Firestore (optional sign-in and sync)
- **PDF.js**, Web Push and **Lucide React** icons
- **Vitest** and **Playwright** for tests
- **Geist** and **Instrument Serif** via `next/font/google`

### Documentation
- [Before and after a release](docs/RELEASE.md)
- [Turn on phone alerts](docs/PHONE-ALERTS.md)

---

*Inspired by [smartduke.studio/demo/day-planner](https://smartduke.studio/demo/day-planner). Dayfold is its own build: the code, the cut-paper scenery, the pictures and the sample content are made for this project.*

</details>

---

<div align="center">

Built by **[Himanshu Singh](https://github.com/himanshudev28)** · [Open Dayfold](https://dayfold-nine.vercel.app)

</div>
