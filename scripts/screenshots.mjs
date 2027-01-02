// Takes the README pictures from a running Dayfold, signed out, on the built-in demo.
// Usage: node scripts/screenshots.mjs [url]   (default http://localhost:3218)
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const BASE = (process.argv[2] ?? "http://localhost:3218").replace(/\/$/, "");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "screenshots");
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
// A late morning, so the banners show daylight and Today keeps its daytime order
const HOUR = [10, 40];

// Development badge, pop-ups and reminder cards have no place in a picture
const CLEAN_CSS = `
  nextjs-portal { display: none !important; }
  [aria-live="polite"] > .fixed, [aria-label="Block reminder"] { display: none !important; }
  *, *::before, *::after { caret-color: transparent !important; }
`;

const H1 = {
  today: /\S/,
  calendar: /(January|February|March|April|May|June|July|August|September|October|November|December)/,
  plans: /\S/,
  practice: /^Practice$/,
  health: /^Look after you, today$/,
  money: /^Every coin, calmly counted\.$/,
  family: /^Home, together\.$/,
  library: /^Reading & learning$/,
  journal: /^Notes to future you$/,
  settings: /^Settings$/,
};

const errors = [];

async function open(browser, viewport, phone = false) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    colorScheme: "light",
    locale: "en-IN",
    serviceWorkers: "block",
    isMobile: phone,
    hasTouch: phone,
  });
  const page = await context.newPage();
  const at = new Date();
  at.setHours(HOUR[0], HOUR[1], 0, 0);
  await page.clock.setFixedTime(at);
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  await page.goto(`${BASE}/#today`, { waitUntil: "load", timeout: 120_000 });
  await page.addStyleTag({ content: CLEAN_CSS });
  await page.locator("h1").first().waitFor({ timeout: 120_000 });
  return { context, page };
}

/** Waits for fonts, for every picture on screen and for finite animations to end. */
async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    () => {
      const onScreen = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      };
      const pictures = [...document.images].filter(onScreen).every((i) => i.complete && i.naturalWidth > 0);
      const moving = document
        .getAnimations()
        .some((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity);
      return pictures && !moving;
    },
    null,
    { timeout: 30_000 },
  );
  // Scripted motion (counts, rings, charts) is not in getAnimations
  await page.waitForTimeout(1500);
}

async function go(page, id) {
  await page.evaluate((hash) => (window.location.hash = hash), id);
  await page.locator("h1").filter({ hasText: H1[id] }).first()
    .waitFor({ timeout: 90_000 })
    .catch(() => {
      throw new Error(`#${id}: expected h1 ${H1[id]} is missing`);
    });
  await page.locator("main").evaluate((m) => m.scrollTo(0, 0));
  await settle(page);
}

const jpg = (name) => ({ path: join(OUT, `${name}.jpg`), type: "jpeg", quality: 82 });

async function shot(page, name) {
  // No hover tips or focus rings left over from a click
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur?.());
  // The demo counts money in rupees
  if ((await page.locator("body").innerText()).includes("$")) errors.push(`${name}: a "$" is on the page`);
  await page.screenshot(jpg(name));
  console.log(`wrote ${name}.jpg`);
}

/** The part of the page that covers these Today cards, found by their headings. */
async function shotSections(page, name, headings) {
  const sections = headings.map((h) =>
    page.locator("main section").filter({ has: page.getByRole("heading", { name: h, exact: true }) }).last(),
  );
  // Tall enough that the whole part is on screen at once
  await page.setViewportSize({ width: DESKTOP.width, height: 1600 });
  await sections[0].evaluate((el) => el.scrollIntoView({ block: "start" }));
  for (const s of sections) await s.waitFor();
  await settle(page);
  const boxes = await Promise.all(sections.map((s) => s.boundingBox()));
  const pad = 12;
  const x = Math.min(...boxes.map((b) => b.x)) - pad;
  const y = Math.min(...boxes.map((b) => b.y)) - pad;
  const width = Math.max(...boxes.map((b) => b.x + b.width)) + pad - x;
  const height = Math.max(...boxes.map((b) => b.y + b.height)) + pad - y;
  await page.mouse.move(0, 0);
  await page.screenshot({ ...jpg(name), clip: { x, y, width, height } });
  console.log(`wrote ${name}.jpg`);
  await page.setViewportSize(DESKTOP);
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const light = await open(browser, DESKTOP);
  const page = light.page;
  await go(page, "today");
  await shot(page, "today");
  await shotSections(page, "timeline-drag", ["Your day"]);
  await shotSections(page, "needs-mood", ["Needs attention", "How are you today?"]);

  for (const id of ["calendar", "plans", "practice", "health", "money", "family", "library", "journal", "settings"]) {
    await go(page, id);
    await shot(page, id);
    if (id !== "plans") continue;
    for (const [tab, name] of [["This week", "plans-week"], ["Review", "plans-review"]]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      await settle(page);
      await shot(page, name);
    }
  }
  await light.context.close();

  const dark = await open(browser, DESKTOP);
  await settle(dark.page);
  // The app's own theme button; the system's colour scheme alone changes nothing
  await dark.page.getByRole("button", { name: "Switch to dark mode" }).click();
  await dark.page.locator('.dl[data-theme="dark"]').waitFor();
  await go(dark.page, "today");
  await shot(dark.page, "today-dark");
  await dark.context.close();

  const phone = await open(browser, PHONE, true);
  await go(phone.page, "today");
  await shot(phone.page, "today-phone");
  await phone.context.close();
} finally {
  await browser.close();
}

if (errors.length) {
  console.error(`\nConsole errors (${errors.length}):\n${errors.join("\n")}`);
  process.exit(1);
}
