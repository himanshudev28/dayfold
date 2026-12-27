/**
 * Keeps Dayfold working offline, and shows phone alerts. Registered as /sw.js?v=<build>, so
 * each build gets its own worker and its own cache, filled in one go while it installs.
 * Only the app's files are stored here, never the planner, accounts or books.
 * One file on purpose: an imported script that fails to load once is missing until the next release.
 * To switch it off for everybody, see docs/RELEASE.md.
 */
(() => {
  const PREFIX = "dayfold-";
  const BUILD = new URL(self.location.href).searchParams.get("v") || "none";
  const CACHE = PREFIX + BUILD;
  const PATIENCE = 3000; // how long a slow network may hold up a file we already have
  const LAST_RESORT = 20000; // how long slow storage may take when there is nothing else to show
  const PAGE_LOADS = 5000; // time for a stored page to read its own files from the cache
  const BUILD_HEADER = "x-dayfold-build";
  // A note in our cache: the build the site serves, when that is not ours
  const SITE_BUILD = "/site-build";

  /** Files with no hash in their name. A known, finite set, so the cache stays small. */
  const isPublic = (path) => /^\/(covers|family|icons|pdfjs)\//.test(path) || path === "/manifest.webmanifest";
  const isHashed = (path) => path.startsWith("/_next/static/");

  // Every page asks for these, and the build's list does not have them
  const TAB_ICONS = ["/icons/icon-32.png", "/icons/icon.svg"];

  const PDF_WORKER = "/pdfjs/pdf.worker.min.mjs";
  // The first page of a book seldom asks for these, and a later one may first be opened offline.
  // Without its decoder a scanned page stays blank. The cmaps are large: stored only once used.
  const PDF_PARTS = [
    "/pdfjs/wasm/jbig2_nowasm_fallback.js",
    "/pdfjs/wasm/openjpeg_nowasm_fallback.js",
    "/pdfjs/standard_fonts/FoxitSymbol.pfb",
    "/pdfjs/standard_fonts/FoxitDingbats.pfb",
  ];

  const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

  /** Storage can fail or hang. Then it counts as "not stored". */
  const lookup = (read) => Promise.race([Promise.resolve().then(read).catch(() => undefined), wait(LAST_RESORT)]);
  /** For somebody who is online that must never matter: the network does not wait longer than this. */
  const soon = (kept) => Promise.race([kept, wait(PATIENCE)]);

  const ourCaches = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX));

  /** The files of one build, as next.config.ts listed them: { files, extras: { account, pdf } }. */
  const listPath = (cacheName) => `/_next/static/${cacheName.slice(PREFIX.length)}/app-files.json`;
  async function listed(path) {
    const list = await (await caches.open(CACHE)).match(listPath(CACHE));
    if (!list) return false;
    const { files, extras } = await list.json();
    return files.includes(path) || Object.values(extras).flat().includes(path);
  }

  async function download(path, mode) {
    const response = await fetch(path, { cache: mode });
    if (response.status !== 200 || response.redirected) throw new Error(`${path}: ${response.status}`);
    await response.clone().arrayBuffer(); // the whole file, not just its headers
    return response;
  }

  /** What this visitor has needed beyond the build's list: sign-in or PDF code, and public files. */
  async function usedSoFar() {
    const extras = new Set();
    const files = new Set(TAB_ICONS);
    for (const name of await ourCaches()) {
      const cache = await caches.open(name);
      const paths = (await cache.keys()).map((request) => new URL(request.url).pathname);
      paths.filter(isPublic).forEach((path) => files.add(path));
      const list = await cache.match(listPath(name));
      if (!list) continue;
      for (const [extra, chunks] of Object.entries((await list.json()).extras)) {
        if (chunks.some((chunk) => paths.includes(chunk))) extras.add(extra);
      }
    }
    return { extras, files };
  }

  /** The page is always stored last, so a cache that has it has everything. */
  const pageOf = (cacheName) => caches.match("/", { cacheName, ignoreVary: true });
  const isComplete = async (cacheName) => Boolean(await pageOf(cacheName));

  /** Downloads a build. Nothing is stored before every file has arrived, or removed before all are stored. */
  async function fill(build, mode) {
    const name = PREFIX + build;
    const page = await download("/", "no-store");
    if (page.headers.get(BUILD_HEADER) !== build) throw new Error("The site serves another build");
    const list = await download(listPath(name), mode);
    const { files, extras } = await list.clone().json();
    const used = await usedSoFar();
    const needed = [...files, ...[...used.extras].flatMap((extra) => extras[extra] ?? [])];
    const optional = [...used.files].filter((path) => !needed.includes(path));

    const fresh = new Map([[listPath(name), list]]);
    await Promise.all([
      ...needed.map(async (path) => fresh.set(path, await download(path, mode))),
      ...optional.map(async (path) => {
        const file = await download(path, mode).catch((error) => {
          if (error instanceof TypeError) throw error; // no connection. Otherwise this build no longer has the file.
        });
        if (file) fresh.set(path, file);
      }),
    ]);
    fresh.set("/", page);

    const replacing = await isComplete(name);
    const cache = await caches.open(name);
    try {
      for (const [path, file] of fresh) await cache.put(path, file);
    } catch (error) {
      // The disk is full. A whole older copy stays as it was; half a new one is of no use.
      if (!replacing) await caches.delete(name);
      throw error;
    }
    for (const request of await cache.keys()) {
      if (!fresh.has(new URL(request.url).pathname)) await cache.delete(request);
    }
  }

  /** Removes other builds, except one that a tab is still running: it may yet ask for its files. */
  async function prune() {
    const open = self.navigator.locks ? (await self.navigator.locks.query()).held.map((lock) => lock.name) : [];
    const old = (await ourCaches()).filter((name) => name !== CACHE && !open.includes(name));
    await Promise.all(old.map((name) => caches.delete(name)));
  }

  /** Stores what the page loaded before this worker was there to see it. */
  async function keep(paths) {
    const cache = await caches.open(CACHE);
    for (const path of new Set(paths)) {
      if (await cache.match(path)) continue;
      if (!isPublic(path) && !(await listed(path))) continue;
      await download(path, "default").then((file) => cache.put(path, file)).catch(() => {});
    }
  }

  /** The browser may have emptied the cache; and the page has files we have not seen. */
  async function greet(paths) {
    if (!(await isComplete(CACHE))) await fill(BUILD, "default");
    await keep(paths);
    if ((await usedSoFar()).extras.has("pdf")) await keep([PDF_WORKER, ...PDF_PARTS]);
    await prune();
  }

  /** A hashed file never changes, so any stored copy will do, from any build. */
  async function cacheFirst(event, path) {
    const kept = lookup(() => caches.match(path, { ignoreVary: true }));
    const stored = await soon(kept);
    if (stored) return stored;
    const live = fetch(event.request);
    const store = async (response) => {
      if (response.status === 200 && (await listed(path))) await (await caches.open(CACHE)).put(path, response);
    };
    event.waitUntil(live.then((response) => store(response.clone())).catch(() => {}));
    return networkFirst(live, () => kept);
  }

  /** The stored copy steps in when the network fails, is slow, or answers with an error. */
  function networkFirst(live, read) {
    const kept = lookup(read);
    const orLive = async (stored) => (await stored) ?? live;
    // The browser follows a redirect itself when it gets one back as it is
    const good = (response) => response.ok || response.type === "opaqueredirect";
    return Promise.race([
      live.then((response) => (good(response) ? response : orLive(soon(kept))), () => orLive(kept)),
      wait(PATIENCE).then(() => orLive(kept)),
    ]);
  }

  /** The page of the build the site serves, if a slow load had us store it, or else our own. */
  async function storedPage() {
    const [note, own] = await Promise.all([caches.match(SITE_BUILD, { cacheName: CACHE }), pageOf(CACHE)]);
    return (note && (await pageOf(PREFIX + (await note.text())))) || own;
  }

  function openPage(event) {
    const live = fetch("/", { cache: "no-cache", redirect: "manual" });
    const answer = networkFirst(live, storedPage);
    event.waitUntil(followSite(live, answer).catch(() => {}));
    return answer;
  }

  /**
   * A stored page must not outlive its release because the network is always slow. What the
   * site really serves is looked at even when it came too late to be shown.
   */
  async function followSite(live, answer) {
    const response = await live;
    if (response.status !== 200) return;
    const build = response.headers.get(BUILD_HEADER);
    const late = (await answer) !== response;
    if (!build) {
      // This release has no worker: it was rolled back to before there was one
      await self.registration.unregister();
      if (late) await wait(PAGE_LOADS);
      await Promise.all((await ourCaches()).map((name) => caches.delete(name)));
    } else if (build === BUILD) {
      await (await caches.open(CACHE)).delete(SITE_BUILD);
    } else if (late) {
      // Normally the page itself gets the new worker. One that crashes cannot, so the next load gets the new page.
      await wait(PAGE_LOADS);
      if (!(await isComplete(PREFIX + build))) await fill(build, "default");
      await (await caches.open(CACHE)).put(SITE_BUILD, new Response(build));
    }
  }

  function publicFile(event, path) {
    const live = fetch(event.request);
    const store = async (response) => {
      if (response.status === 200) await (await caches.open(CACHE)).put(path, response);
    };
    event.waitUntil(live.then((response) => store(response.clone())).catch(() => {}));
    if (path === PDF_WORKER) event.waitUntil(keep(PDF_PARTS).catch(() => {}));
    return networkFirst(live, async () => (await caches.open(CACHE)).match(path, { ignoreVary: true }));
  }

  self.addEventListener("install", (event) => event.waitUntil(fill(BUILD, "default")));
  self.addEventListener("activate", (event) =>
    event.waitUntil(prune().catch(() => {}).then(() => self.clients.claim())),
  );

  self.addEventListener("fetch", (event) => {
    const { request } = event;
    const { origin, pathname } = new URL(request.url);
    // Everything not named below goes to the network untouched: /api/, other hosts, Firebase
    if (request.method !== "GET" || origin !== self.location.origin || request.headers.has("range")) return;
    if (request.mode === "navigate") {
      if (pathname === "/") event.respondWith(openPage(event));
    } else if (isHashed(pathname)) event.respondWith(cacheFirst(event, pathname));
    else if (isPublic(pathname)) event.respondWith(publicFile(event, pathname));
  });

  self.addEventListener("message", (event) => {
    const { type, files = [] } = event.data ?? {};
    if (type === "SKIP_WAITING") self.skipWaiting();
    if (type === "HELLO") event.waitUntil(greet(files).catch(() => {}));
    if (type === "REFILL") {
      const answer = (ok) => event.ports[0]?.postMessage(ok);
      event.waitUntil(fill(BUILD, "reload").then(prune).then(() => answer(true), () => answer(false)));
    }
  });

  /** Where a tap on a phone alert leads. All others open Today. */
  const ALERT_VIEWS = { bill: "#money", birthday: "#family", plant: "#family" };

  self.addEventListener("push", (event) => {
    let data = {};
    try {
      data = event.data?.json() ?? {};
    } catch {
      // unreadable: the plain message below
    }
    // Every push must show something: iPhone cancels a subscription that stays silent
    event.waitUntil(
      self.registration.showNotification(String(data.title || "Dayfold"), {
        body: String(data.body || "You have a reminder. Tap to open your day."),
        icon: "/icons/icon-192.png",
        badge: "/icons/badge.png",
        // The same reminder sent again replaces the first without a second sound
        tag: String(data.id || "dayfold"),
        data: { kind: String(data.kind || "") },
      }),
    );
  });

  self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    // The address is built here from the kind, never taken from the message
    const kind = event.notification.data?.kind;
    const view = Object.hasOwn(ALERT_VIEWS, kind) ? ALERT_VIEWS[kind] : "#today";
    const url = new URL(`/${view}`, self.location.origin).href;
    event.waitUntil(
      (async () => {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
        if (!open) return self.clients.openWindow(url);
        try {
          const focused = await open.focus();
          // Only the part after # changes, so the page does not reload
          if (focused.url !== url) await focused.navigate(url);
        } catch {
          await self.clients.openWindow(url); // the window is not ours to move
        }
      })(),
    );
  });
})();
