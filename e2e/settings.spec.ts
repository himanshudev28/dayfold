import type { Locator, Page } from "@playwright/test";
import { createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { asFile, makePdf } from "./pdf-fixtures";
import { expect, goTo, open, openSettings, pageWords, seedPlanner, settle, STORAGE_KEY, test } from "./helpers";

const SECTIONS = ["Day plan", "To-dos", "Bills", "Birthdays", "Water", "Habits", "Focus", "Plants"] as const;

const heading = (page: Page) => page.getByRole("heading", { name: "Settings", exact: true });
const mainSwitch = (page: Page) => page.getByRole("switch", { name: "All website notifications", exact: true });
const row = (page: Page, section: (typeof SECTIONS)[number]) =>
  page.getByRole("switch", { name: `${section}, website`, exact: true });
const clearCache = (page: Page) => page.getByRole("button", { name: "Clear cache", exact: true });
/* The rail's own: Today's hero has a button of the same name */
const settingsButton = (page: Page) => page.locator("aside").getByRole("button", { name: "Settings", exact: true });

/* Pop-ups: a noon at which exactly water, one plant and focus have something to say */
const NOON = new Date(2027, 2, 10, 12, 0).getTime();
const WATER = "No water logged yet today";
const PLANT = "Monty is thirsty";
const FOCUS = "No focus session yet";

/**
 * Settings at noon, with a date that later() can move. The timers stay real: page.clock would leave the
 * pop-up's animation hanging. The app looks every 2 seconds whether a pop-up is due.
 */
async function atNoon(page: Page) {
  const demo = createInitialState("2027-03-10");
  const planner: PlannerState = {
    ...demo,
    blocks: [],
    tasks: [],
    bills: [],
    birthdays: [],
    habits: [],
    plants: demo.plants.filter((p) => p.name === "Monty").map((p) => ({ ...p, daysUntilWater: 0 })),
    waterGlasses: 0,
    waterLastTime: "",
    focusSessionsDone: 0,
    focusMinutesToday: 0,
  };
  await seedPlanner(page, planner);
  await page.addInitScript((noon) => {
    const Real = Date;
    const w = window as unknown as { ahead: number };
    w.ahead = noon - Real.now();
    const now = () => Real.now() + w.ahead;
    window.Date = new Proxy(Real, {
      construct: (target, args, self) => Reflect.construct(target, args.length ? args : [now()], self),
      apply: () => new Real(now()).toString(),
      get: (target, key) => (key === "now" ? now : Reflect.get(target, key)),
    });
  }, NOON);
  await openSettings(page);
}

const later = (page: Page, seconds: number) =>
  page.evaluate((s) => {
    (window as unknown as { ahead: number }).ahead += s * 1000;
  }, seconds);

/** Goes to another view and keeps a list of every pop-up from then on, also of one nobody waited for. */
async function watchPopups(page: Page) {
  await goTo(page, "Journal");
  await expect(heading(page)).toHaveCount(0);
  await page.evaluate(
    (texts) => {
      const w = window as unknown as { seen: string[] };
      w.seen = [];
      new MutationObserver((changes) => {
        for (const node of changes.flatMap((c) => [...c.addedNodes])) {
          w.seen.push(...texts.filter((t) => node.textContent?.includes(t)));
        }
      }).observe(document.body, { childList: true, subtree: true });
    },
    [WATER, PLANT, FOCUS],
  );
  return () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}

test("Settings opens from the rail, the command palette and its address", async ({ page }) => {
  await open(page);
  await settingsButton(page).click();
  await expect(heading(page)).toBeVisible();
  await expect(page).toHaveURL(/#settings$/);

  await goTo(page, "Today");
  await expect(heading(page)).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByRole("combobox", { name: "Search and commands" });
  await input.fill("settings");
  const results = page.getByRole("listbox", { name: "Results" });
  await expect(results.getByRole("option", { selected: true })).toContainText("Settings");
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(heading(page)).toBeVisible();

  await page.reload(); // now by its address alone
  await expect(heading(page)).toBeVisible();
});

test("every section starts switched on, and a choice survives a reload", async ({ page }) => {
  await openSettings(page);
  await expect(mainSwitch(page)).toBeChecked();
  for (const section of SECTIONS) await expect(row(page, section), section).toBeChecked();

  await row(page, "Water").click();
  await expect(row(page, "Water")).not.toBeChecked();
  await page.reload();
  await expect(row(page, "Water")).not.toBeChecked();
  await expect(row(page, "To-dos")).toBeChecked();
  await expect(mainSwitch(page)).toBeChecked();
});

test("the main switch turns the rows off and brings their choices back", async ({ page }) => {
  await openSettings(page);
  await row(page, "Bills").click();
  await mainSwitch(page).click();
  await expect(mainSwitch(page)).not.toBeChecked();
  for (const section of SECTIONS) await expect(row(page, section), section).toBeDisabled();

  await page.reload();
  await expect(mainSwitch(page)).not.toBeChecked();
  await mainSwitch(page).click();
  for (const section of SECTIONS) {
    await expect(row(page, section), section).toBeEnabled();
    await expect(row(page, section), section).toBeChecked({ checked: section !== "Bills" });
  }
});

test("a second tab follows", async ({ page, context }) => {
  const other = await context.newPage();
  await openSettings(page);
  await openSettings(other);
  await row(page, "Plants").click();
  await expect(row(other, "Plants")).not.toBeChecked();
  await mainSwitch(other).click();
  await expect(mainSwitch(page)).not.toBeChecked();
  await expect(row(page, "Water")).toBeDisabled();
});

test("with Water off no water pop-up comes, and the others still do", async ({ page }) => {
  await atNoon(page);
  await row(page, "Water").click();
  const seen = await watchPopups(page);
  // Water would have had its turn within any three
  for (let count = 1; count <= 5; count++) {
    await later(page, 181);
    await expect.poll(async () => (await seen()).length, { timeout: 8_000 }).toBe(count);
  }
  expect(await seen()).toEqual([PLANT, FOCUS, PLANT, FOCUS, PLANT]);
});

test("with everything off no pop-up comes, but logging a glass is still confirmed", async ({ page }) => {
  await atNoon(page);
  await mainSwitch(page).click();
  const seen = await watchPopups(page);
  await later(page, 3600);
  await page.waitForTimeout(4_500); // two looks at an hour without a pop-up
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("option", { name: /Log a glass of water/ }).click();
  await expect(page.getByText("Glass logged", { exact: true })).toBeVisible();
  expect(await seen()).toEqual([]);

  // Switched on again, one comes: the wait above was a fair one
  await settingsButton(page).click();
  await mainSwitch(page).click();
  await expect.poll(async () => (await seen()).length, { timeout: 10_000 }).toBeGreaterThan(0);
});

test("switching a section off hides its pop-up on screen", async ({ page }) => {
  await atNoon(page);
  await later(page, 21);
  const water = page.getByText(WATER, { exact: true });
  await expect(water).toBeVisible();
  await row(page, "Water").click();
  await expect(water).toHaveCount(0, { timeout: 2_000 }); // by itself it stays over 5 seconds
});

test("no phone switches when phone alerts are not set up", async ({ page }) => {
  await openSettings(page);
  const notifications = page.getByRole("region", { name: "Notifications", exact: true });
  await expect(notifications.getByRole("switch")).toHaveCount(SECTIONS.length + 1);
  await expect(page.getByRole("switch", { name: /phone/i })).toHaveCount(0);
});

/* What must outlive "Clear cache" */
const storage = (page: Page) => page.evaluate(() => ({ ...window.localStorage }) as Record<string, string>);
const books = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done) => {
        const request = indexedDB.open("dayfold_books");
        request.onsuccess = () => {
          const count = request.result.transaction("files").objectStore("files").count();
          count.onsuccess = () => {
            request.result.close();
            done(count.result);
          };
        };
      }),
  );

test("Clear cache leaves the planner, the choices and the PDFs as they were", async ({ page }) => {
  await open(page);
  await goTo(page, "Library");
  await page.getByTestId("shelf").getByRole("button", { name: "Add book" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByLabel("PDF file").setInputFiles(asFile("small.pdf", makePdf({ pages: 1, title: "Kept Book" })));
  await expect(dialog.getByLabel("Pages")).toHaveValue("1");
  await dialog.getByRole("button", { name: "Add book" }).click();
  await expect(dialog).toHaveCount(0);

  await settingsButton(page).click();
  await row(page, "Habits").click();
  await settle(page);
  const before = await storage(page);
  expect(before[STORAGE_KEY]).toContain("Kept Book");
  expect(before.dayfold_notifications).toContain("habit");
  expect(await books(page)).toBe(1);

  await clearCache(page).click();
  await expect(page.getByText(/cleared/i)).toBeVisible({ timeout: 15_000 }); // the app files are downloaded again
  await settle(page);
  const after = await storage(page);
  expect(after[STORAGE_KEY] === before[STORAGE_KEY], "planner, byte for byte").toBe(true);
  expect(after).toMatchObject(before);
  expect(await books(page)).toBe(1);
  await page.reload();
  await expect(row(page, "Habits")).not.toBeChecked();
});

test("offline, Clear cache refuses and removes nothing", async ({ page, context, consoleErrors }) => {
  const cached = () =>
    page.evaluate(async () => {
      const names = (await caches.keys()).sort();
      return Promise.all(names.map(async (n) => [n, (await (await caches.open(n)).keys()).length]));
    });
  await openSettings(page);
  // Let the service worker finish storing its files, so that only a removal could change the list
  await page.evaluate(() => Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 5_000))]).then(() => {}));
  let last = "";
  const steady = async () => last === (last = JSON.stringify(await cached()));
  await expect.poll(steady, { intervals: [700], timeout: 10_000 }).toBe(true);
  const before = { storage: await storage(page), cached: await cached() };
  await context.setOffline(true);
  await clearCache(page).click();
  await expect(page.getByText(/offline|online|internet|connection/i).first()).toBeVisible();
  expect({ storage: await storage(page), cached: await cached() }).toEqual(before);
  await context.setOffline(false);
  // The browser itself logs requests that fail while offline
  const real = consoleErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));
  consoleErrors.splice(0, consoleErrors.length, ...real);
});

/** Presses Tab until the target has the focus. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("everything works with the keyboard alone", async ({ page }) => {
  await open(page);
  await tabTo(page, settingsButton(page));
  await page.keyboard.press("Enter");
  await expect(heading(page)).toBeVisible();

  await tabTo(page, mainSwitch(page));
  await page.keyboard.press("Space");
  await expect(mainSwitch(page)).not.toBeChecked();
  await page.keyboard.press("Enter");
  await expect(mainSwitch(page)).toBeChecked();
  await expect(mainSwitch(page)).toBeFocused();

  for (const section of SECTIONS) {
    await tabTo(page, row(page, section));
    await page.keyboard.press("Space");
    await expect(row(page, section), section).not.toBeChecked();
  }
  await page.keyboard.press("Enter");
  await expect(row(page, "Plants")).toBeChecked();
  await tabTo(page, clearCache(page));
});

test("no $ and no NaN on the page", async ({ page }) => {
  await openSettings(page);
  await page.waitForTimeout(350); // let the view finish its entrance
  const words = await pageWords(page);
  expect(words).toContain("Clear cache");
  expect(words).not.toContain("$");
  expect(words).not.toMatch(/\bNaN\b|\bundefined\b|\[object /);
});

/** Texts of the view with less contrast than WCAG AA asks, as "ratio text". Text over a gradient is left out. */
function faintText(page: Page) {
  return page.getByRole("main").evaluate((main) => {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
    const light = (color: number[]) => {
      const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const faint: string[] = [];
    let checked = 0;
    for (const el of main.querySelectorAll<HTMLElement>("*")) {
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
      if (!text || el.offsetWidth <= 1 || el.closest(":disabled, [aria-disabled=true]")) continue;
      const style = getComputedStyle(el);
      const layers: number[][] = [];
      let opacity = 1;
      let gradient = false;
      for (let at: HTMLElement | null = el; at; at = at.parentElement) {
        const own = getComputedStyle(at);
        opacity *= Number(own.opacity);
        if (layers.at(-1)?.[3] === 1) continue;
        if (own.backgroundImage !== "none") gradient = true;
        layers.push(rgba(own.backgroundColor));
      }
      if (gradient) continue;
      const back = layers.reduceRight((under, layer) => over(layer, under), [255, 255, 255]);
      const ink = rgba(style.color);
      const front = over([...ink.slice(0, 3), ink[3] * opacity], back);
      const [low, high] = [light(front), light(back)].sort((a, b) => a - b);
      const ratio = (high + 0.05) / (low + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      checked += 1;
      if (ratio < (large ? 3 : 4.5)) faint.push(`${ratio.toFixed(2)} ${text}`);
    }
    return checked > 8 ? faint : ["too little text was found"];
  });
}

/** Cards lower down fade in only once they are scrolled to. */
async function revealAll(page: Page) {
  await page.getByRole("main").evaluate(async (main) => {
    for (let y = 0; y < main.scrollHeight; y += 300) {
      main.scrollTo(0, y);
      await new Promise((done) => setTimeout(done, 120));
    }
  });
}

test("dark mode has readable text", async ({ page }) => {
  await openSettings(page);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");
  await revealAll(page);
  await expect.poll(() => faintText(page)).toEqual([]); // polled: the view fades in
});

test.describe("at 1360 x 768", () => {
  test.use({ viewport: { width: 1360, height: 768 } });

  test("the whole rail is on screen, with nothing on top of each other", async ({ page }) => {
    await open(page);
    const rail = page.locator("aside").filter({ has: page.getByRole("navigation", { name: "Primary" }) });
    const parts = await rail.getByRole("button").all(); // the last is their picture, in its level ring
    expect(parts.length).toBeGreaterThanOrEqual(14);
    let bottom = 0;
    for (const part of parts) {
      await expect(part).toBeInViewport({ ratio: 1 });
      const box = (await part.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(bottom - 0.5);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
      bottom = box.y + box.height;
    }
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Settings opens from More, fits, and every switch is big enough to tap", async ({ page }) => {
    await open(page);
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "More" }).tap();
    const sheet = page.getByRole("dialog", { name: "More" });
    await sheet.getByRole("button", { name: "Settings", exact: true }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(heading(page)).toBeVisible();

    const extra = await page.evaluate(() =>
      [document.documentElement, document.querySelector("main")!].map((el) => el.scrollWidth - el.clientWidth),
    );
    expect(extra, "page and view").toEqual([0, 0]);

    for (const control of [mainSwitch(page), ...SECTIONS.map((s) => row(page, s))]) {
      const box = (await control.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    await row(page, "Plants").tap(); // the last one is not stuck under the bottom bar
    await expect(row(page, "Plants")).not.toBeChecked();
    await expect(clearCache(page)).toBeVisible();
  });
});
