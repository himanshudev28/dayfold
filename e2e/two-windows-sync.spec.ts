/*
 * Two real Chrome windows on one account, each with the real store and sync. Only
 * Google and Firestore are stood in for, by a server in this file. The pages come
 * from here too (see `browser`), so no build and no address is needed.
 */
import path from "node:path";
import { build } from "esbuild";
import type { BrowserContext, Page } from "@playwright/test";
import { createServer } from "../tests/helpers/cloud";
import { userKey } from "../src/lib/cloud/copy";
import type { DocWrite } from "../src/lib/cloud/sync";
import { STORAGE_KEY } from "../src/lib/persist";
import { createInitialState } from "../src/lib/seed";
import { expect, test } from "./helpers";

const ADDRESS = "http://localhost:3999/";
const here = (name: string) => path.join(__dirname, "windows", name);
const COPY = userKey("u");

let script: Promise<string> | null = null;
/** The page as one script, with this folder's files in place of Google and Firestore. */
const bundle = () =>
  (script ??= build({
    entryPoints: [here("page.tsx")],
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    plugins: [
      {
        name: "stand-ins",
        setup({ onResolve }) {
          onResolve({ filter: /\/auth$/ }, (a) => (a.importer.endsWith("useCloudSync.ts") || a.importer.endsWith("store.tsx") ? { path: here("auth.ts") } : null));
          onResolve({ filter: /\/(client|remote|device)$/ }, (a) => (a.importer.includes("/src/") ? { path: here("remote.ts") } : null));
        },
      },
    ],
  }).then((r) => r.outputFiles[0].text));

/** Serves the page to every window of this browser, and is its server. */
async function browser(context: BrowserContext) {
  const js = await bundle();
  await context.route(`${ADDRESS}**`, (route) =>
    route.request().url() === ADDRESS
      ? route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><title>Dayfold</title><link rel="icon" href="data:,"><div id="root"></div><script>${js.replaceAll("</script", "<\\/script")}</script>` })
      : route.fulfill({ status: 404, body: "" }),
  );
  const server = createServer();
  const slow = () => new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 200));
  await context.exposeFunction("serverAll", async () => {
    await slow();
    return { docs: server.docs, seen: server.seen, at: server.at };
  });
  await context.exposeFunction("serverCommit", async (read: Record<string, number | null>, writes: DocWrite[]) => {
    await slow();
    if (Object.entries(read).some(([name, at]) => (server.at[name] ?? null) !== at)) return false;
    server.apply(writes, Object.fromEntries(writes.map((w) => [w.doc, { ...server.seen[w.doc], ...w.seen }])));
    return true;
  });
  return server;
}

const shown = (page: Page) => page.locator("pre").textContent().then((text) => JSON.parse(text!));
const tap = (page: Page) => page.evaluate(() => window.planner.addWater(1));
const day = (server: ReturnType<typeof createServer>) => {
  const name = Object.keys(server.docs).filter((n) => n.startsWith("days/")).sort().at(-1);
  return (name ? server.docs[name] : {}) as { waterGlasses?: number; steps?: number; focusMinutes?: number };
};
const keys = (page: Page) => page.evaluate(() => Object.keys(localStorage));

test.setTimeout(90_000);

async function windows(context: BrowserContext, page: Page, consoleErrors: string[], signIn = true) {
  const server = await browser(context);
  await page.goto(ADDRESS);
  await expect(page.locator("pre")).toBeVisible();
  const second = async () => {
    const other = await context.newPage();
    other.on("pageerror", (e) => consoleErrors.push(`another window: ${e.message}`));
    await other.goto(ADDRESS);
    await expect(other.locator("pre")).toBeVisible();
    return other;
  };
  if (signIn) {
    await page.evaluate(() => window.planner.signIn());
    await expect.poll(async () => (await shown(page)).asks).toBe(true);
    await page.evaluate(() => window.planner.chooseFirstSignIn("fresh"));
    await saved(page);
  }
  return { server, a: page, b: await second(), second };
}
const saved = async (...pages: Page[]) => {
  for (const page of pages) await expect.poll(() => shown(page), { timeout: 20_000 }).toMatchObject({ syncStatus: "saved", mode: "own" });
};

test("six glasses in two windows, offline, are six online", async ({ page, context, consoleErrors }) => {
  const { server, a, b } = await windows(context, page, consoleErrors);
  await saved(a, b);
  await context.setOffline(true);
  for (let i = 0; i < 6; i += 1) await tap(i % 2 ? b : a);
  await expect.poll(async () => [(await shown(a)).water, (await shown(b)).water]).toEqual([6, 6]);
  expect((await shown(a)).syncStatus).toBe("offline");
  expect((await shown(b)).syncStatus).toBe("offline");
  await context.setOffline(false);
  await expect.poll(() => day(server).waterGlasses, { timeout: 20_000 }).toBe(6);
  await saved(a, b);
  // Nothing more comes of it, and another device's glass is added once
  server.apply([{ doc: Object.keys(server.docs).find((n) => n.startsWith("days/"))!, changes: [{ path: ["waterGlasses"], value: 7 }] }]);
  await expect.poll(async () => [(await shown(a)).water, (await shown(b)).water]).toEqual([7, 7]);
  await a.waitForTimeout(4000);
  expect([day(server).waterGlasses, (await shown(a)).water, (await shown(b)).water]).toEqual([7, 7, 7]);
});

/* The first visit after an update: the stored planner is from a Dayfold that knew no
   lead, and no Sticky either. What is added before this window leads is added once */
test("what is added the moment an older planner opens is there once", async ({ page, context }) => {
  await browser(context);
  const old: Partial<ReturnType<typeof createInitialState>> = createInitialState("2027-03-10");
  delete old.sticky;
  await page.goto(ADDRESS);
  await expect(page.locator("pre")).toBeVisible();
  await page.addInitScript(
    ([key, planner]) => {
      localStorage.clear();
      localStorage.setItem(key, planner);
      const wait = setInterval(() => {
        if (!document.querySelector("pre")) return;
        clearInterval(wait);
        for (const ms of [0, 1, 10, 50, 90, 110, 150, 300]) setTimeout(() => window.planner.addSticky(`after ${ms}`, "note"), ms);
      }, 1);
    },
    [STORAGE_KEY, JSON.stringify(old)] as const,
  );
  for (let i = 0; i < 5; i += 1) {
    await page.reload();
    await page.waitForTimeout(1500);
    const texts = await page.evaluate((key) => [window.planner.state, JSON.parse(localStorage.getItem(key)!)].map((s) => s.sticky.map((x: { text: string }) => x.text)), STORAGE_KEY);
    const all = [300, 150, 110, 90, 50, 10, 1, 0].map((ms) => `after ${ms}`);
    expect(texts).toEqual([all, all]);
  }
});

test("the window with the lead is frozen or does not answer, and nothing is lost or doubled", async ({ page, context, consoleErrors }) => {
  const { server, a, b } = await windows(context, page, consoleErrors);
  await saved(a, b);
  const life = await context.newCDPSession(a);
  await tap(a);
  await life.send("Page.setWebLifecycleState", { state: "frozen" });
  await tap(b);
  await expect.poll(async () => (await shown(b)).water).toBe(2);
  await expect.poll(() => day(server).waterGlasses, { timeout: 20_000 }).toBe(2);
  await life.send("Page.setWebLifecycleState", { state: "active" });
  await tap(a);
  await expect.poll(async () => [(await shown(a)).water, (await shown(b)).water]).toEqual([3, 3]);

  // Busy for three seconds, with a tap not saved yet: the lead is taken from it
  await a.evaluate(() => {
    window.planner.addWater(1);
    setTimeout(() => {
      const until = Date.now() + 3000;
      while (Date.now() < until);
    }, 0);
  });
  await tap(b);
  await expect.poll(() => day(server).waterGlasses, { timeout: 20_000 }).toBe(5);
  await expect.poll(async () => [(await shown(a)).water, (await shown(b)).water]).toEqual([5, 5]);
  await saved(a, b);
});

test("a window in view hears from another device when the one that leads is put out of view", async ({ page, context, consoleErrors }) => {
  const { server, a, b } = await windows(context, page, consoleErrors);
  await saved(a, b);
  await tap(a);
  await expect.poll(() => day(server).waterGlasses, { timeout: 20_000 }).toBe(1);
  await saved(a, b);
  await a.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  server.apply([{ doc: Object.keys(server.docs).find((n) => n.startsWith("days/"))!, changes: [{ path: ["waterGlasses"], value: 7 }] }]);
  await expect.poll(async () => [(await shown(a)).water, (await shown(b)).water], { timeout: 10_000 }).toEqual([7, 7]);
});

test("with storage full the windows fall silent, and none goes back to less than it showed", async ({ page, context, consoleErrors }) => {
  const { a, b } = await windows(context, page, consoleErrors, false);
  await tap(a);
  await expect.poll(async () => (await shown(b)).water).toBe((await shown(a)).water);
  const { water } = await shown(a);
  const count = (w: Page) => w.evaluate(() => (window as unknown as { busy: number }).busy);
  for (const w of [a, b]) {
    await w.evaluate((key) => {
      const page = window as unknown as { busy: number };
      page.busy = 0;
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (k, v) {
        if (k !== key && !k.includes(":left:")) return setItem.call(this, k, v);
        page.busy += 1;
        throw new DOMException("full", "QuotaExceededError");
      };
      const { postMessage } = BroadcastChannel.prototype;
      BroadcastChannel.prototype.postMessage = function (m) {
        page.busy += 1;
        return postMessage.call(this, m);
      };
    }, STORAGE_KEY);
  }
  for (const [i, w] of [a, b, a].entries()) {
    await tap(w);
    await expect.poll(async () => (await shown(w)).water).toBe(water + i + 1);
    await w.waitForTimeout(1200);
  }
  await a.waitForTimeout(2000);
  const before = (await count(a)) + (await count(b));
  await a.waitForTimeout(5000);
  expect((await count(a)) + (await count(b))).toBe(before);
  expect([(await shown(a)).water, (await shown(b)).water]).toEqual([water + 3, water + 2]);
});

test("what is added the moment the page opens is there once when the stored planner cannot be read", async ({ page, context }) => {
  await browser(context);
  await page.goto(ADDRESS);
  await expect(page.locator("pre")).toBeVisible();
  for (const raw of ['{"broken', '{"currentDate":1}']) {
    const other = await context.newPage();
    await other.addInitScript(
      ([key, broken]) => {
        localStorage.clear();
        localStorage.setItem(key, broken);
        const wait = setInterval(() => {
          if (!window.planner) return;
          clearInterval(wait);
          Object.assign(window, { steps: window.planner.state.steps });
          window.planner.addSteps(10);
          window.planner.addTask("once");
        }, 1);
      },
      [STORAGE_KEY, raw] as const,
    );
    await page.goto("about:blank");
    await other.goto(ADDRESS);
    await other.waitForTimeout(2000);
    const was = await other.evaluate(() => (window as unknown as { steps: number }).steps);
    const now = await shown(other);
    expect([now.steps - was, now.tasks.filter((t: string) => t === "once").length], raw).toEqual([10, 1]);
    await other.close();
  }
});

test("a focus timer that ends is credited once", async ({ page, context, consoleErrors }) => {
  const { a, b } = await windows(context, page, consoleErrors);
  await saved(a, b);
  const before = await shown(a);
  await a.evaluate(() => {
    window.planner.startFocusTimer(null);
    window.planner.change((s) => ({ ...s, focusTimer: { ...s.focusTimer, endsAt: Date.now() + 1500 } }));
  });
  for (const w of [a, b]) {
    await expect.poll(() => shown(w), { timeout: 10_000 }).toMatchObject({ minutes: before.minutes + 25, flowers: before.flowers + 1 });
  }
  await a.waitForTimeout(3500);
  for (const w of [a, b]) expect(await shown(w)).toMatchObject({ minutes: before.minutes + 25, flowers: before.flowers + 1 });
  await saved(a, b);
});

test("a first sign-in in two windows asks once and makes one planner, and today's water stays with the guest", async ({ page, context, consoleErrors }) => {
  const { server, a, b } = await windows(context, page, consoleErrors, false);
  const guest = (await shown(a)).water;
  await tap(a);
  await a.evaluate(() => window.planner.addTask("Brought along"));
  for (const w of [a, b]) await w.evaluate(() => window.planner.signIn());
  for (const w of [a, b]) await expect.poll(async () => (await shown(w)).asks).toBe(true);
  await a.evaluate(() => window.planner.chooseFirstSignIn("bring"));
  await expect.poll(async () => (await shown(b)).asks).toBe(false); // without a click
  await saved(a, b);
  for (const w of [a, b]) {
    expect(await shown(w)).toMatchObject({ water: 0 });
    expect((await shown(w)).tasks.filter((t: string) => t === "Brought along")).toHaveLength(1);
  }
  expect((await a.evaluate((key) => JSON.parse(localStorage.getItem(key)!), STORAGE_KEY)).waterGlasses).toBe(guest + 1);
  await tap(b);
  await expect.poll(() => day(server).waterGlasses, { timeout: 20_000 }).toBe(1);
  await expect.poll(async () => (await shown(a)).water).toBe(1);
});

test("two windows that answer the first question at the same moment make one planner", async ({ page, context, consoleErrors }) => {
  const { a, b } = await windows(context, page, consoleErrors, false);
  await a.evaluate(() => window.planner.addTask("Brought along"));
  for (const w of [a, b]) await w.evaluate(() => window.planner.signIn());
  for (const w of [a, b]) await expect.poll(async () => (await shown(w)).asks).toBe(true);
  await Promise.all([a.evaluate(() => window.planner.chooseFirstSignIn("bring")), b.evaluate(() => window.planner.chooseFirstSignIn("fresh"))]);
  await saved(a, b);
  await expect.poll(async () => JSON.stringify((await shown(a)).tasks) === JSON.stringify((await shown(b)).tasks)).toBe(true);
});

test("signing out in one window sends what the other has not sent yet, and leaves nothing behind", async ({ page, context, consoleErrors }) => {
  const { server, a, b } = await windows(context, page, consoleErrors);
  await saved(a, b);
  await tap(b);
  const result = await a.evaluate(() => window.planner.signOut());
  expect(result).toMatchObject({ ok: true });
  expect(day(server).waterGlasses).toBe(1);
  for (const w of [a, b]) await expect.poll(async () => (await shown(w)).mode).toBe("guest");
  await a.waitForTimeout(1500);
  expect((await keys(a)).filter((k) => k.startsWith(COPY) || k === "dayfold_signed_in" || k === "dayfold_last_uid")).toEqual([]);
});

test("windows opened, closed, reloaded and used at random: every step counts once", async ({ page, context, consoleErrors }) => {
  test.setTimeout(180_000);
  const { server, a, b, second } = await windows(context, page, consoleErrors);
  await saved(a, b);
  const open = [a, b];
  const log: string[] = [];
  const any = (n: number) => Math.floor(Math.random() * n);
  let steps = 0;
  for (let i = 0; i < 40; i += 1) {
    const at = any(open.length);
    log.push(`${at}`);
    await open[at].evaluate(() => window.planner.addSteps(10));
    steps += 10;
    const what = Math.random();
    if (what < 0.1) {
      log.push("reload");
      await open[at].reload();
      await expect(open[at].locator("pre")).toBeVisible();
    } else if (what < 0.2 && open.length > 1) {
      log.push("close");
      const closed = open[at].waitForEvent("close", { timeout: 30_000 });
      await open[at].close({ runBeforeUnload: true });
      await closed;
      open.splice(at, 1);
    } else if (what < 0.3 && open.length < 4) {
      log.push("open");
      open.push(await second());
    } else if (what < 0.4) {
      const off = Math.random() < 0.5;
      log.push(off ? "offline" : "online");
      await context.setOffline(off);
    } else if (what < 0.6) await open[0].waitForTimeout(any(3000));
  }
  await context.setOffline(false);
  await expect.poll(() => day(server).steps, { timeout: 60_000, message: log.join(" ") }).toBe(steps);
  for (const w of open) await expect.poll(async () => (await shown(w)).steps, { message: log.join(" ") }).toBe(steps);
  await open[0].waitForTimeout(4000);
  expect(day(server).steps, log.join(" ")).toBe(steps);
});
