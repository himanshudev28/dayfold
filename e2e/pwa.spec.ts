import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { asFile, makePdf } from "./pdf-fixtures";
import { goTo, quickAdd, ready, saved, settle, VIEWS } from "./helpers";

/**
 * Stands in front of the real server so a test can cut the connection or release a new version.
 * A new version gets another build id and other names for its hashed files, and the old names are gone.
 */
class Site {
  private server!: Server;
  private hashes = new Set<string>();
  private build = "";
  private released = "";
  url = "";
  /** What a real site can do to its visitors. */
  slow = 0; // the page takes this many milliseconds
  noNewWorker = false; // as when the stored page crashes before it registers one
  movedTo = "";
  withdrawn = false; // back to a release from before the service worker
  switchedOff = false; // scripts/sw-off.js released as public/sw.js
  missing = ""; // a file the server fails to send
  asked: string[] = [];
  constructor(private target: string) {}

  private rename = (hash: string, by: number) =>
    [...hash].map((digit) => ((parseInt(digit, 16) + by) & 15).toString(16)).join("");
  private publish(text: string) {
    if (!this.released) return text;
    return text
      .replaceAll(this.build, this.released)
      .replace(/[0-9a-f]{16}/g, (hash) => (this.hashes.has(hash) ? this.rename(hash, 1) : hash));
  }

  async start() {
    this.build = (await fetch(this.target)).headers.get("x-dayfold-build")!;
    const list = await (await fetch(`${this.target}/_next/static/${this.build}/app-files.json`)).text();
    this.hashes = new Set(list.match(/(?<=[-./])[0-9a-f]{16}(?=[-.])/g));
    this.server = createServer(async (request, response) => {
      let path = request.url!;
      this.asked.push(path);
      if (path === "/") {
        if (request.method === "HEAD" && this.noNewWorker) return void response.writeHead(500).end();
        if (request.method === "GET" && this.slow) await new Promise((done) => setTimeout(done, this.slow));
        if (this.movedTo) return void response.writeHead(307, { location: this.movedTo }).end();
        if (this.withdrawn) return void response.writeHead(200, { "content-type": "text/html" }).end("<h1>Older release</h1>");
      }
      if (path === "/moved") return void response.writeHead(200, { "content-type": "text/html" }).end("<h1>Moved here</h1>");
      if (this.missing && path.endsWith(this.missing)) return void response.writeHead(500).end();
      if (this.switchedOff && path.startsWith("/sw.js")) {
        const headers = { "content-type": "text/javascript", "cache-control": "no-cache" };
        return void response.writeHead(200, headers).end(readFileSync("scripts/sw-off.js"));
      }
      if (this.released && path.startsWith("/_next/static/")) {
        const old = [...this.hashes].some((hash) => path.includes(hash)) || path.includes(this.build);
        if (old) return void response.writeHead(404).end();
        path = path
          .replace(this.released, this.build)
          .replace(/[0-9a-f]{16}/g, (hash) => (this.hashes.has(this.rename(hash, -1)) ? this.rename(hash, -1) : hash));
      }
      const answer = await fetch(this.target + path, { method: request.method });
      const headers = Object.fromEntries(answer.headers);
      for (const name of ["content-encoding", "content-length", "transfer-encoding", "connection", "etag"]) delete headers[name];
      if (headers["x-dayfold-build"]) headers["x-dayfold-build"] = this.publish(headers["x-dayfold-build"]);
      const body = Buffer.from(await answer.arrayBuffer());
      const text = /html|javascript|json|css/.test(headers["content-type"] ?? "");
      response.writeHead(answer.status, headers).end(text ? this.publish(body.toString("utf8")) : body);
    });
    await new Promise<void>((done) => this.server.listen(0, "localhost", done));
    this.url = `http://localhost:${(this.server.address() as AddressInfo).port}`;
  }
  release() {
    this.released = randomUUID();
    return this.released;
  }
  takeBack() {
    this.released = "";
  }
  async cut(context: BrowserContext) {
    await context.setOffline(true);
    await this.stop();
  }
  async stop() {
    this.server.closeAllConnections();
    await new Promise((done) => this.server.close(done));
  }
}

const test = base.extend<{ site: Site }>({
  site: async ({ baseURL }, run) => {
    const site = new Site(baseURL!);
    await site.start();
    await run(site);
    await site.stop().catch(() => {});
  },
});
test.use({ serviceWorkers: "allow" });
test.setTimeout(60_000);

const message = (page: Page) => page.getByText("New version ready");
const refresh = (page: Page) => page.getByRole("button", { name: "Refresh", exact: true });
const cacheNames = (page: Page) => page.evaluate(() => caches.keys());
const stored = (page: Page) =>
  page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname);
    }
    return paths.sort();
  });

/** The first visit: done once the worker has its files and looks after the page. */
async function visit(page: Page, site: Site, path = "/") {
  await page.goto(site.url + path);
  await ready(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated", null, { timeout: 20_000 });
}

/** The app looks for a new version when it is shown again after half an hour. */
const comeBackLater = (page: Page) =>
  page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 31 * 60_000;
    document.dispatchEvent(new Event("visibilitychange"));
    Date.now = now;
  });

const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { marked: boolean }).marked = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { marked?: boolean }).marked === true);

/** Everything that went wrong on a page: errors in the console and files that did not arrive. */
function troubles(page: Page) {
  const list: string[] = [];
  page.on("console", (m) => m.type() === "error" && list.push(m.text()));
  page.on("pageerror", (e) => list.push(e.message));
  page.on("requestfailed", (r) => {
    const reason = r.failure()?.errorText;
    if (reason !== "net::ERR_ABORTED") list.push(`${r.url()} ${reason}`); // cancelled by a reload
  });
  return list;
}

async function walk(page: Page) {
  for (const view of VIEWS) {
    await goTo(page, view);
    await expect(page.locator("main")).toContainText(/\w{3}/);
    await page.waitForTimeout(300);
    const broken = await page.evaluate(() =>
      [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src),
    );
    expect(broken, `${view} pictures`).toEqual([]);
  }
  await page.evaluate(() => (window.location.hash = "#settings"));
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].map((font) => font.status);
  });
  expect(fonts).toContain("loaded");
  expect(fonts).not.toContain("error");
}

test("after one visit the app opens offline with every view, its fonts and pictures", async ({ page, context, site }) => {
  await visit(page, site);
  await site.cut(context);
  await page.close();
  const later = await context.newPage();
  const wrong = troubles(later);
  await later.goto(site.url);
  await ready(later);
  await walk(later);
  expect(wrong).toEqual([]);
});

test("a first visit shows no message, never reloads and stores no sign-in or PDF code", async ({ page, site }) => {
  await page.goto(site.url);
  await mark(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated", null, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  expect(await marked(page)).toBe(true);
  await expect(message(page)).toHaveCount(0);
  const paths = await stored(page);
  expect(paths.filter((path) => !/^\/(_next\/static|covers|family|icons)\/|^\/$|^\/manifest\.webmanifest$/.test(path))).toEqual([]);
  const code = await page.evaluate(async (all) => {
    const files = all.filter((path) => path.endsWith(".js"));
    return (await Promise.all(files.map(async (path) => (await caches.match(path))!.text()))).join("\n");
  }, paths);
  expect(code).not.toMatch(/identitytoolkit\.googleapis\.com|firestore\.googleapis\.com|GlobalWorkerOptions=/);
});

const filesInStore = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number[]>((done, fail) => {
        const request = indexedDB.open("dayfold_books");
        request.onerror = () => fail(request.error);
        request.onsuccess = () => {
          const all = request.result.transaction("files").objectStore("files").getAll();
          all.onsuccess = () => {
            request.result.close();
            done(all.result.map((file) => file.size ?? file.byteLength ?? file.blob?.size));
          };
        };
      }),
  );

test("clear cache keeps the planner and a book, and the app still works offline", async ({ page, context, site }) => {
  await visit(page, site);
  await quickAdd(page, "Buy oat milk tomorrow");
  await goTo(page, "Library");
  await page.getByTestId("shelf").getByRole("button", { name: "Add book" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByLabel("PDF file").setInputFiles(asFile("small.pdf", makePdf({ pages: 3, title: "The Small Book" })));
  await expect(dialog.getByLabel("Title")).toHaveValue("The Small Book");
  await dialog.getByRole("button", { name: "Reading now" }).click();
  await dialog.getByRole("button", { name: "Add book" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Read", exact: true }).click();
  const page1 = (p: Page) => p.getByRole("dialog", { name: /^Reading / }).locator('[data-page="1"] canvas[data-drawn]');
  await expect(page1(page)).toBeVisible();
  await page.keyboard.press("Escape");

  await page.evaluate(() => (window.location.hash = "#settings"));
  await expect(page.getByRole("button", { name: "Clear cache" })).toBeVisible();
  await settle(page);
  const planner = await saved(page);
  const books = await filesInStore(page);
  expect(books).toHaveLength(1);
  // The last of the files that come along with a first PDF, for its later pages
  await expect.poll(() => stored(page)).toContain("/pdfjs/standard_fonts/FoxitDingbats.pfb");
  const before = await stored(page);
  // A damaged copy, to see that it is really replaced
  await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    await cache.put("/", new Response("damaged"));
    await cache.put("/covers/left-over.webp", new Response("x"));
  });

  await page.getByRole("button", { name: "Clear cache" }).click();
  await expect(page.getByText("Cache cleared")).toBeVisible({ timeout: 30_000 });
  expect(await saved(page)).toEqual(planner);
  expect(await filesInStore(page)).toEqual(books);
  expect(await stored(page)).toEqual(before);

  await site.cut(context);
  const wrong = troubles(page);
  await page.goto(`${site.url}/#library`);
  await page.reload();
  await ready(page);
  await walk(page);
  await goTo(page, "Library");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page1(page)).toBeVisible();
  expect(wrong).toEqual([]);
  expect(JSON.stringify(await saved(page))).toContain("oat milk");
});

test("clear cache offline is refused and removes nothing", async ({ page, context, site }) => {
  await visit(page, site, "/#settings");
  await page.waitForTimeout(500);
  const before = await stored(page);
  expect(before.length).toBeGreaterThan(20);
  await site.cut(context);
  await page.getByRole("button", { name: "Clear cache" }).click();
  await expect(page.getByText("You are offline. Nothing was removed.")).toBeVisible();
  await expect(page.getByText("Cache cleared")).toHaveCount(0);
  expect(await stored(page)).toEqual(before);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
});

test("a new version waits for Refresh, keeps the latest edit, and leaves an older tab working", async ({ page, context, site }) => {
  await visit(page, site);
  const [oldCache] = await cacheNames(page);
  const other = await context.newPage();
  const wrong = troubles(other);
  await visit(other, site, "/#library");
  await mark(page);

  const build = site.release();
  await comeBackLater(page);
  await expect(message(page)).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  expect(await marked(page), "no reload without a tap").toBe(true);
  expect(await cacheNames(page)).toContain(oldCache);

  // The edit is not saved yet when Refresh is tapped
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  await page.getByLabel("What to add").fill("Water the ferns tomorrow");
  const unsaved = await page.evaluate(async () => {
    (document.querySelector('[aria-label="What to add"]') as HTMLInputElement).form!.requestSubmit();
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent === "Refresh")!;
    await new Promise((r) => setTimeout(r, 30));
    const notYet = !JSON.stringify({ ...localStorage }).includes("ferns");
    button.click();
    return notYet;
  });
  expect(unsaved).toBe(true);
  await page.waitForFunction(() => !(window as unknown as { marked?: boolean }).marked);
  await ready(page);
  await expect.poll(async () => JSON.stringify(await saved(page))).toContain("ferns");
  expect(await page.content()).toContain(build);

  // The other tab still runs the old version, whose files are gone from the site
  await expect(message(other)).toBeVisible({ timeout: 20_000 });
  await other.getByTestId("shelf").getByRole("button", { name: "Add book" }).click();
  await expect(other.getByRole("dialog", { name: "Add a book" })).toBeVisible();
  expect(wrong).toEqual([]);
  await other.keyboard.press("Escape");
  await refresh(other).click();
  await expect(message(other)).toHaveCount(0);

  // With no tab left on it, the old version's files go
  await expect.poll(() => cacheNames(other), { timeout: 10_000 }).toEqual([`dayfold-${build}`]);
  await expect(message(page)).toHaveCount(0);
  await site.cut(context);
  await page.reload();
  await ready(page);
  await walk(page);
  expect(await page.content()).toContain(build);
});

test("opening the site after a release starts the new version without a message", async ({ page, context, site }) => {
  await visit(page, site);
  await page.close();
  const build = site.release();
  const later = await context.newPage();
  await later.goto(site.url);
  await mark(later);
  await expect.poll(() => cacheNames(later), { timeout: 20_000 }).toEqual([`dayfold-${build}`]);
  await expect(message(later)).toHaveCount(0);
  expect(await marked(later)).toBe(true);
});

test("a version that is taken back again is not offered any more", async ({ page, site }) => {
  await visit(page, site);
  site.release();
  await comeBackLater(page);
  await expect(message(page)).toBeVisible({ timeout: 20_000 });
  site.takeBack();
  await comeBackLater(page);
  await expect(message(page)).toHaveCount(0);
  await page.reload();
  await ready(page);
  await page.waitForTimeout(3000);
  await expect(message(page)).toHaveCount(0);
});

test("a new version whose file keeps failing is not asked for at every tab switch", async ({ page, site }) => {
  await visit(page, site);
  site.release();
  site.missing = "/covers/paper-moons.webp";
  await comeBackLater(page);
  const tries = () => site.asked.filter((path) => path.startsWith("/sw.js")).length;
  await expect.poll(tries).toBeGreaterThan(1);
  await page.waitForTimeout(1000);
  const before = tries();
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(150);
  }
  expect(tries()).toBe(before);
  await expect(message(page)).toHaveCount(0);
});

test("clear cache on a full disk removes nothing and the app still opens offline", async ({ page, context, site }) => {
  await visit(page, site, "/#settings");
  await page.waitForTimeout(500);
  const before = await stored(page);
  const devtools = await context.newCDPSession(page);
  await devtools.send("Storage.overrideQuotaForOrigin", { origin: site.url, quotaSize: 1 });
  await page.getByRole("button", { name: "Clear cache" }).click();
  await expect(page.getByText("The files could not be downloaded again. Nothing was removed.")).toBeVisible({ timeout: 20_000 });
  expect(await stored(page)).toEqual(before);
  await site.cut(context);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
});

test("a redirect of the page is followed", async ({ page, site }) => {
  await visit(page, site);
  site.movedTo = "/moved";
  await page.goto(site.url);
  await expect(page.getByRole("heading", { name: "Moved here" })).toBeVisible();
  expect(page.url()).toBe(`${site.url}/moved`);
});

const workers = (page: Page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);

test("on a slow network, a release from before the worker is shown at the second load", async ({ page, site }) => {
  await visit(page, site);
  site.withdrawn = true;
  site.slow = 4000;
  const wrong = troubles(page);
  await page.goto(site.url);
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible(); // the stored page, whole
  await expect.poll(() => cacheNames(page), { timeout: 20_000 }).toEqual([]);
  expect(wrong).toEqual([]);
  await page.goto(site.url);
  await expect(page.getByRole("heading", { name: "Older release" })).toBeVisible();
  expect(await workers(page)).toBe(0);
});

test("on a slow network, a stored page that never registers the new worker is replaced at the next load", async ({ page, site }) => {
  await visit(page, site);
  const build = site.release();
  site.noNewWorker = true;
  site.slow = 4000;
  await page.reload();
  expect(await page.content()).not.toContain(build);
  await expect
    .poll(() => page.evaluate(async (name) => Boolean(await caches.match("/", { cacheName: name })), `dayfold-${build}`), { timeout: 25_000 })
    .toBe(true);
  await page.waitForTimeout(300);
  const wrong = troubles(page);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  expect(await page.content()).toContain(build);
  expect(wrong.filter((text) => !text.includes("500"))).toEqual([]);
});

test("scripts/sw-off.js removes the worker and its files, keeps the planner and never reloads", async ({ page, site }) => {
  await visit(page, site);
  await quickAdd(page, "Buy oat milk tomorrow");
  await settle(page);
  site.switchedOff = true;
  site.release();
  await page.reload();
  await ready(page);
  await mark(page);
  await page.waitForTimeout(4000); // the released page registers it again, once
  await expect.poll(() => workers(page)).toBe(0);
  expect(await cacheNames(page)).toEqual([]);
  expect(await marked(page)).toBe(true);
  await page.reload();
  await ready(page);
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  expect(JSON.stringify(await saved(page))).toContain("oat milk");
});

for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } })) {
  test(`the message covers neither the pop-ups nor the buttons on a ${name}`, async ({ page, site }) => {
    await page.setViewportSize(viewport);
    await visit(page, site);
    site.release();
    await comeBackLater(page);
    await expect(message(page)).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /^Quick add/ }).filter({ visible: true }).first().click();
    await page.getByLabel("What to add").fill("Buy stamps");
    await page.getByLabel("What to add").press("Enter");
    // Quick add stays up for the next entry
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    const card = (await refresh(page).locator("..").boundingBox())!;
    const popup = (await page.locator('[aria-live="polite"] > div').first().boundingBox())!;
    if (process.env.PWA_SHOTS) await page.screenshot({ path: `${process.env.PWA_SHOTS}/${name}.png` });
    expect(card.y + card.height).toBeLessThanOrEqual(popup.y);
    const covered = await page.evaluate(({ x, y, width, height }) => {
      const hit = (r: DOMRect) => r.x < x + width && r.right > x && r.y < y + height && r.bottom > y;
      return [...document.querySelectorAll("button")]
        .filter((b) => getComputedStyle(b).position === "fixed" && b.offsetWidth && hit(b.getBoundingClientRect()))
        .map((b) => b.textContent || b.ariaLabel);
    }, card);
    expect(covered).toEqual([]);
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(message(page)).toHaveCount(0);
  });
}

test("Settings offers the browser's install window, or the steps when it cannot", async ({ page, site }) => {
  await visit(page, site, "/#settings");
  const button = page.getByRole("button", { name: "Install as an app" });
  const steps = page.getByText("Open Dayfold from the new icon.");
  await expect(steps).toHaveCount(0);
  await button.click();
  await expect(steps).toBeVisible();
  await button.click();
  await expect(steps).toHaveCount(0);
  const held = await page.evaluate(() => {
    const offer = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(offer, { prompt: async () => void ((window as unknown as { asked: boolean }).asked = true) });
    window.dispatchEvent(offer);
    return offer.defaultPrevented;
  });
  expect(held).toBe(true);
  await button.click();
  expect(await page.evaluate(() => (window as unknown as { asked?: boolean }).asked)).toBe(true);
  await expect(steps).toHaveCount(0);
  await expect(button).toBeVisible(); // refused: it can be tried again
});

test.describe("on an iPhone", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Safari/604.1" });
  test("Settings shows the Share steps", async ({ page, site }) => {
    await visit(page, site, "/#settings");
    await page.getByRole("button", { name: "Install as an app" }).click();
    await expect(page.getByText("Choose “Add to Home Screen”.")).toBeVisible();
  });
});
