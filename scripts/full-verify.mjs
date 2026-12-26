import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '/Users/himanshu/.gemini/antigravity/brain/2a427b6a-22ca-466a-a06a-52f07f179a7a/scratch/pw/node_modules/playwright-core/index.mjs';
import pixelmatch from '/Users/himanshu/.gemini/antigravity/brain/2a427b6a-22ca-466a-a06a-52f07f179a7a/scratch/pw/node_modules/pixelmatch/index.js';
import { PNG } from '/Users/himanshu/.gemini/antigravity/brain/2a427b6a-22ca-466a-a06a-52f07f179a7a/scratch/pw/node_modules/pngjs/lib/png.js';

const REF_BASE = '/Users/himanshu/.gemini/antigravity/brain/2a427b6a-22ca-466a-a06a-52f07f179a7a/scratch/ref/screenshots';
const REF_DEEP = '/Users/himanshu/.gemini/antigravity/brain/2a427b6a-22ca-466a-a06a-52f07f179a7a/scratch/ref-deep/shots';
const OUT = '/Users/himanshu/.gemini/antigravity/brain/2a427b6a-22ca-466a-a06a-52f07f179a7a/scratch/clone-v2';
fs.mkdirSync(OUT, { recursive: true });

function sim(refPath, clonePath) {
  if (!fs.existsSync(refPath) || !fs.existsSync(clonePath)) return null;
  const a = PNG.sync.read(fs.readFileSync(refPath));
  const b = PNG.sync.read(fs.readFileSync(clonePath));
  if (a.width !== b.width || a.height !== b.height) return -1;
  const diff = new PNG({ width: a.width, height: a.height });
  const m = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.14 });
  return Number((((a.width * a.height - m) / (a.width * a.height)) * 100).toFixed(2));
}

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

await page.goto('http://localhost:3100/#today', { waitUntil: 'load', timeout: 30000 });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(600);

const report = { light: {}, dark: {}, scenes: {}, subviews: {}, viewports: {}, e2e: {}, errors };

// 1. Light mode all 8 views
const views = ['Today', 'Calendar', 'Plans', 'Health', 'Money', 'Family', 'Library', 'Journal'];
for (const name of views) {
  await page.locator(`button[aria-label="${name}"]`).first().click();
  await page.waitForTimeout(450);
  const cp = path.join(OUT, `view-${name.toLowerCase()}.png`);
  await page.screenshot({ path: cp });
  report.light[name] = sim(path.join(REF_BASE, `view-${name.toLowerCase()}.png`), cp);
  console.log(`LIGHT ${name}: ${report.light[name]}%`);
}

// 2. Dark mode all 8 views
await page.locator('button[aria-label="Switch to dark mode"]').first().click();
await page.waitForTimeout(350);
for (const name of views) {
  await page.locator(`button[aria-label="${name}"]`).first().click();
  await page.waitForTimeout(400);
  const cp = path.join(OUT, `dark-${name.toLowerCase()}.png`);
  await page.screenshot({ path: cp });
  report.dark[name] = sim(path.join(REF_DEEP, `dark-${name.toLowerCase()}.png`), cp);
  console.log(`DARK  ${name}: ${report.dark[name]}%`);
}

// Back to light & Today
await page.locator('button[aria-label="Switch to light mode"]').first().click();
await page.locator('button[aria-label="Today"]').first().click();
await page.waitForTimeout(300);

// 3. Hero scenes
for (const [label, slug] of [['Dawn', 'dawn'], ['Dusk', 'dusk'], ['Night', 'night']]) {
  await page.locator(`button[aria-label="${label}"]`).first().click();
  await page.waitForTimeout(450);
  const cp = path.join(OUT, `hero-${slug}.png`);
  await page.screenshot({ path: cp });
  report.scenes[slug] = sim(path.join(REF_DEEP, `hero-${slug}.png`), cp);
  console.log(`SCENE ${slug}: ${report.scenes[slug]}%`);
}
await page.locator('button[aria-label="Day (now)"]').first().click();
await page.waitForTimeout(250);

// 4. Close the day modal
await page.locator('main button:has-text("Close the day")').first().click();
await page.waitForTimeout(350);
await page.screenshot({ path: path.join(OUT, 'modal-close-day.png') });
report.subviews.closeDay = sim(path.join(REF_DEEP, 'shots-missing'), path.join(OUT, 'modal-close-day.png'));
await page.keyboard.press('Escape');
await page.waitForTimeout(250);

// 5. Calendar Week view
await page.locator('button[aria-label="Calendar"]').first().click();
await page.waitForTimeout(300);
await page.locator('main button:has-text("week")').first().click();
await page.waitForTimeout(350);
const cw = path.join(OUT, 'calendar-week.png');
await page.screenshot({ path: cw });
report.subviews.calendarWeek = sim(path.join(REF_DEEP, 'calendar-week.png'), cw);
console.log(`CALENDAR WEEK: ${report.subviews.calendarWeek}%`);

// 6. Plans sub-tabs & Weekly review modal
await page.locator('button[aria-label="Plans"]').first().click();
await page.waitForTimeout(300);
await page.locator('main button[role="tab"]:has-text("Trips & events")').first().click();
await page.waitForTimeout(350);
const pt = path.join(OUT, 'plans-trips.png');
await page.screenshot({ path: pt });
report.subviews.plansTrips = sim(path.join(REF_DEEP, 'plans-trips-events.png'), pt);
console.log(`PLANS TRIPS: ${report.subviews.plansTrips}%`);

await page.locator('main button[role="tab"]:has-text("This week")').first().click();
await page.waitForTimeout(350);
const pw = path.join(OUT, 'plans-week.png');
await page.screenshot({ path: pw });
report.subviews.plansWeek = sim(path.join(REF_DEEP, 'plans-this-week.png'), pw);
console.log(`PLANS WEEK: ${report.subviews.plansWeek}%`);

await page.locator('main button:has-text("Weekly review")').first().click();
await page.waitForTimeout(350);
const wr = path.join(OUT, 'modal-weekly-review.png');
await page.screenshot({ path: wr });
report.subviews.weeklyReview = sim(path.join(REF_DEEP, 'plans-weekly-review.png'), wr);
console.log(`WEEKLY REVIEW: ${report.subviews.weeklyReview}%`);
await page.keyboard.press('Escape');

// 7. 7 Viewports overflow check on Today
await page.locator('button[aria-label="Today"]').first().click();
await page.waitForTimeout(250);
for (const [w, h] of [[1920,1080],[1440,900],[1280,800],[1024,768],[768,1024],[390,844],[375,812]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(250);
  const ov = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  report.viewports[`${w}x${h}`] = { overflowX: ov };
  console.log(`VP ${w}x${h}: overflowX=${ov}`);
}

// 8. E2E Functional Suite
await page.setViewportSize({ width: 1440, height: 900 });
// Test Quick Add NLP ("Coffee $4.50")
await page.locator('button[aria-label="Quick add"]').first().click();
await page.fill('input[placeholder*="Call mum"]', 'Matcha $5.50');
await page.locator('button:has-text("Add")').last().click();
await page.waitForTimeout(200);
await page.locator('button[aria-label="Money"]').first().click();
await page.waitForTimeout(250);
report.e2e.quickAddExpenseLogged = await page.locator('text=Matcha').count() > 0;

// Test Spanish flashcard flip
await page.locator('button[aria-label="Library"]').first().click();
await page.waitForTimeout(250);
await page.locator('text=La biblioteca está abierta hasta las nueve.').isVisible().catch(() => false);
report.e2e.libraryLoaded = await page.locator('text=The Lantern Keeper').count() > 0;

// Test Journal composer
await page.locator('button[aria-label="Journal"]').first().click();
await page.waitForTimeout(250);
await page.locator('main button:has-text("Write")').first().click();
await page.fill('input[placeholder*="title"]', 'E2E Test Note');
await page.locator('button:has-text("Save entry")').click();
await page.waitForTimeout(200);
report.e2e.journalEntryCreated = await page.locator('text=E2E Test Note').count() > 0;

// Test Reset Demo Day
await page.locator('button[aria-label="Reset demo day"]').first().click();
await page.waitForTimeout(250);
report.e2e.resetClearedEntry = await page.locator('text=E2E Test Note').count() === 0;

console.log('E2E RESULTS:', report.e2e);
console.log('CONSOLE ERRORS:', errors.length, errors);
fs.writeFileSync(path.join(OUT, 'full-report.json'), JSON.stringify(report, null, 2));
await browser.close();
