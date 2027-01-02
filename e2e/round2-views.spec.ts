import type { Page } from "@playwright/test";
import { expect, goTo, open, seedPlanner, test } from "./helpers";
import { setPref } from "../src/lib/planner-docs";
import { ACCENTS, type AccentId } from "../src/lib/prefs";
import { createInitialState } from "../src/lib/seed";
import { addDays, toKey } from "../src/lib/dates";
import type { PlannerState, ThemeMode } from "../src/lib/types";

const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpKDQAAAABJRU5ErkJggg==";

function planner(set: Record<string, unknown> = {}, theme: ThemeMode = "light"): PlannerState {
  let state: PlannerState = { ...createInitialState(toKey(new Date())), theme };
  for (const [key, value] of Object.entries(set)) state = setPref(state, key as "name", value as string);
  return state;
}

async function start(page: Page, state: PlannerState) {
  await seedPlanner(page, state);
  await open(page);
  await expect(page.locator(".dl:not([data-settling])")).toBeVisible();
}

const main = (page: Page) => page.locator("main");

test("a chosen name and picture show on Today and on the Family card", async ({ page }) => {
  await start(page, planner({ name: "Zoya", photo: PICTURE }));
  await expect(main(page).locator(".dl-hero img[src^='data:']")).toBeVisible();
  await goTo(page, "Family");
  await expect(main(page).getByText("Zoya").first()).toBeVisible();
  await expect(main(page).locator(`img[src="${PICTURE}"]`).first()).toBeVisible();
});

test("a hidden page takes its buttons with it", async ({ page }) => {
  await start(page, planner({ hiddenPages: ["practice", "journal", "family"] }));
  await expect(page.getByTestId("mood-card")).toBeVisible();
  await expect(page.getByTestId("mood-card").getByRole("link", { name: "Journal" })).toHaveCount(0);
  // The demo's nearest birthday, which the water tile names while Family is shown
  await expect(main(page).locator(".dl-kpi-row")).toBeVisible();
  await expect(main(page).locator(".dl-kpi-row")).not.toContainText("Ananya");
  await goTo(page, "Health");
  await expect(main(page).getByRole("button", { name: /rename workout/ })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Start workout" })).toHaveCount(0);
});

test("with the page shown, Health offers the workout", async ({ page }) => {
  await start(page, planner());
  await expect(main(page).locator(".dl-kpi-row")).toContainText("Ananya");
  await goTo(page, "Health");
  await expect(main(page).getByRole("button", { name: "Start workout" })).toBeVisible();
});

test("renaming yourself on Family works once a name was chosen in Settings", async ({ page }) => {
  await start(page, planner({ name: "Zoya" }));
  await goTo(page, "Family");
  await main(page).getByRole("button", { name: "Edit: Zoya" }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByLabel("Name")).toHaveValue("Zoya");
  await form.getByLabel("Name").fill("Ria");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(main(page).getByRole("button", { name: "Edit: Ria" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(main(page).getByRole("button", { name: "Edit: Zoya" })).toBeVisible();
});

test("with Calendar hidden, nothing offers to open it", async ({ page }) => {
  const state = planner({ hiddenPages: ["calendar"] });
  state.calendarEvents.push({
    id: "z9", title: "Zebra call", date: state.currentDate, time: "09:30", category: "Me", tone: "blue", kind: "event",
  });
  await start(page, state);
  await expect(main(page).locator(".dl-event").first()).toBeVisible();
  await expect(main(page).getByRole("button", { name: /Opens the Calendar/ })).toHaveCount(0);
  await goTo(page, "Plans");
  await page.getByRole("tab", { name: "This week" }).click();
  await expect(main(page).getByRole("button", { name: /Open this week in Calendar/ })).toHaveCount(0);
});

test("with Plans hidden, the savings jar has no link to it", async ({ page }) => {
  await start(page, planner({ hiddenPages: ["plans"] }));
  await goTo(page, "Money");
  await expect(main(page).getByText("/ month").first()).toBeVisible();
  await expect(main(page).getByRole("link", { name: /Goal in Plans/ })).toHaveCount(0);
});

test("a past review card shows the week's word", async ({ page }) => {
  const state = planner();
  state.weeklyReviews = { "2026-12-14": { highlight: "Shipped it", nextFocus: "", word: "Steadfast" } };
  await start(page, state);
  await goTo(page, "Plans");
  await page.getByRole("tab", { name: "Review", exact: true }).click();
  await expect(main(page).locator("article").first()).toContainText("Steadfast");
});

/** Every colour of the built-in blue, as the browser reports it. */
const BLUES = ["52, 81, 232", "95, 120, 255", "69, 96, 240"];

/** Where the built-in blue is still painted in the page's own column. Tones and pictures are left out. */
const blueLeft = (page: Page) =>
  page.evaluate((blues) => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main *")) {
      // The mood scale, the accent swatches and the alert kinds keep their own colours
      if (el.closest("[data-testid='mood-card'], fieldset, [aria-label='Notifications'] li")) continue;
      // A task's category dot keeps the category's colour
      if (el.matches("span.h-1\\.5.w-1\\.5")) continue;
      const style = getComputedStyle(el);
      if (!el.getClientRects().length || style.visibility === "hidden") continue;
      const painted = [
        style.backgroundColor,
        el.textContent?.trim() ? style.color : "",
        parseFloat(style.borderTopWidth) ? style.borderTopColor : "",
      ];
      if (painted.some((c) => blues.some((b) => c.includes(b)))) {
        found.push(`${el.tagName}.${el.getAttribute("class")?.slice(0, 80)} ${el.textContent?.slice(0, 30)}`);
      }
    }
    return found.slice(0, 12);
  }, BLUES);

/** The planner with its blue categories, habits, goals and chips in another colour. */
const recoloured = (state: PlannerState): PlannerState =>
  JSON.parse(JSON.stringify(state).replaceAll('"blue"', '"violet"').replaceAll("#3451e8", "#7c5cff"));

for (const theme of ["light", "dark"] as const) {
  for (const accent of Object.keys(ACCENTS) as AccentId[]) {
    test(`accent ${accent}, ${theme}: Today, Plans and Settings follow it`, async ({ page }) => {
      // Anything the demo saved as blue is made violet, so what is left is the app's own colour
      const chosen = planner({ accent, look: theme }, theme);
      await start(page, accent === "blue" ? chosen : recoloured(chosen));
      await expect(page.locator(".dl")).toHaveAttribute("data-theme", theme);
      const seen: Record<string, string[]> = {};
      const look = async (name: string) => {
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${process.env.SHOTS ?? "test-results"}/${accent}-${theme}-${name}.png` });
        if (accent !== "blue") seen[name] = await blueLeft(page);
      };
      await look("today");
      await goTo(page, "Plans");
      await look("plans");
      await page.getByRole("tab", { name: "This week" }).click();
      await look("week");
      await page.goto("/#settings");
      await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
      await look("settings");
      expect(Object.entries(seen).filter(([, list]) => list.length)).toEqual([]);
    });
  }
}

test("Light, Dark and Automatic change the theme and stay marked", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await start(page, planner());
  await page.goto("/#settings");
  const group = page.getByRole("group", { name: "Theme" });
  const theme = page.locator(".dl");
  for (const [name, shows] of [["Dark", "dark"], ["Light", "light"], ["Automatic", "dark"]] as const) {
    await group.getByRole("radio", { name, exact: true }).click();
    await expect(theme).toHaveAttribute("data-theme", shows);
    await expect(group.getByRole("radio", { name, exact: true })).toBeChecked();
  }
});

/** A planner with two events well away from today, which the month on screen does not show. */
function withVisits(state = planner()): PlannerState {
  const visit = (id: string, title: string, days: number) => ({
    id, title, date: addDays(toKey(new Date()), days), category: "Me" as const, tone: "blue" as const, kind: "event" as const,
  });
  return { ...state, calendarEvents: [...state.calendarEvents, visit("z1", "Zebra visit", 70), visit("y1", "Yak visit", 130)] };
}

async function pick(page: Page, words: string) {
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search and commands" }).fill(words);
  await page.getByRole("group", { name: "Found" }).getByRole("option").first().click();
}

test("a day picked in the palette opens in the Calendar, on arrival and while there", async ({ page }) => {
  await start(page, withVisits());
  await goTo(page, "Money");
  await pick(page, "zebra");
  const day = page.locator('aside[role="dialog"]').filter({ hasText: "Zebra visit" });
  await expect(day).toBeVisible();
  await page.screenshot({ path: `${process.env.SHOTS ?? "test-results"}/calendar-asked-day.png` });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await pick(page, "yak");
  await expect(page.locator('aside[role="dialog"]').filter({ hasText: "Yak visit" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Leaving and coming back does not open it again
  await goTo(page, "Today");
  await goTo(page, "Calendar");
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the Calendar marks today in the accent, on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, planner({ accent: "rose", look: "dark" }, "dark"));
  await page.goto("/#calendar");
  const mark = page.locator("main span.rounded-full[style*='--dl-fill']").first();
  await expect(mark).toHaveCSS("background-color", "rgb(194, 37, 92)");
  await expect(mark).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.SHOTS ?? "test-results"}/calendar-rose-dark-phone.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
