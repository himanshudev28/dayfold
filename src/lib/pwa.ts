/** Installing Dayfold as an app, and the service worker (public/sw.js) that opens it offline. */
import { useSyncExternalStore } from "react";

export interface InstallState {
  /** Running as an installed app now. */
  installed: boolean;
  /** "prompt": install() opens the browser's window. "ios": show the Share steps. "none": not offered here. */
  way: "prompt" | "ios" | "none";
  install: () => Promise<void>;
}

/** Chrome and Edge only, so TypeScript does not know it. */
interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

const ON_PAGE = typeof window !== "undefined";
const STANDALONE = "(display-mode: standalone)";

let offer: InstallPrompt | null = null;
let state: InstallState | null = null;
const listeners = new Set<() => void>();

/** iPadOS says it is a Mac, but no Mac has a touch screen. */
export const isIos = (userAgent: string, touchPoints: number) =>
  /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);

/** Only ever called in the browser. */
export const onPhone = () =>
  /Android|Mobile/.test(navigator.userAgent) || isIos(navigator.userAgent, navigator.maxTouchPoints);

export function installWay(at: { installed: boolean; offered: boolean; ios: boolean }): InstallState["way"] {
  if (at.installed) return "none";
  if (at.offered) return "prompt";
  return at.ios ? "ios" : "none";
}

async function install() {
  const asked = offer;
  if (!asked) return;
  setOffer(null); // the browser lets each offer be used once, and sends another if refused
  await asked.prompt();
}

const NOT_YET: InstallState = { installed: false, way: "none", install };

function read(): InstallState {
  if (state) return state;
  const onIphone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const installed = onIphone || window.matchMedia(STANDALONE).matches;
  const ios = isIos(navigator.userAgent, navigator.maxTouchPoints);
  state = { installed, way: installWay({ installed, offered: offer !== null, ios }), install };
  return state;
}

function changed() {
  state = null;
  listeners.forEach((listener) => listener());
}

function setOffer(next: InstallPrompt | null) {
  offer = next;
  changed();
}

if (ON_PAGE) {
  // Sent once, early, so it is caught here and not when Settings opens
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    setOffer(event as InstallPrompt);
  });
  window.addEventListener("appinstalled", () => setOffer(null));
  // Desktop Chrome moves the open tab into the new app window
  window.matchMedia?.(STANDALONE).addEventListener?.("change", changed);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useInstall = (): InstallState => useSyncExternalStore(subscribe, read, () => NOT_YET);

/** The build this page came from, filled in by next.config.ts. */
export const BUILD = process.env.DAYFOLD_BUILD ?? "";
/** Names this build's cache in public/sw.js, and the lock that says a tab still runs it. */
export const CACHE_PREFIX = "dayfold-";
const BUILD_HEADER = "x-dayfold-build";

export const workerBuild = (worker: ServiceWorker | null | undefined) =>
  worker ? new URL(worker.scriptURL).searchParams.get("v") : null;

/** Resolves once the worker has stored its files, or with null if it could not. */
function stored(worker: ServiceWorker): Promise<ServiceWorker | null> {
  return new Promise((resolve) => {
    const look = () => {
      if (worker.state === "installing") return;
      worker.removeEventListener("statechange", look);
      resolve(worker.state === "redundant" ? null : worker);
    };
    worker.addEventListener("statechange", look);
    look();
  });
}

/** Registers the worker of a build the site serves now. Null when its files could not all be stored. */
export async function workerFor(build: string): Promise<ServiceWorker | null> {
  const url = `/sw.js?v=${encodeURIComponent(build)}`;
  const registration = await navigator.serviceWorker.register(url, { updateViaCache: "none" });
  const workers = [registration?.installing, registration?.waiting, registration?.active];
  const worker = workers.find((one) => workerBuild(one) === build);
  return worker ? stored(worker) : null;
}

/** The build the site serves now. Null when it has none, as before there was a service worker. */
export async function latestBuild(): Promise<string | null> {
  const response = await fetch("/", { method: "HEAD", cache: "no-store" });
  if (!response.ok) throw new Error(`The site answered ${response.status}`);
  return response.headers.get(BUILD_HEADER);
}

const MINUTE = 60_000;
/** How long until the next look: longer after every failure, and soon while a message could go out of date. */
export const nextLook = (failures: number, messageShown: boolean) =>
  failures > 0 ? Math.min(30, 2 ** failures) * MINUTE : (messageShown ? 5 : 30) * MINUTE;

/** Moves to the build that is ready. The planner saves the latest edit as the page goes (pagehide). */
export async function refreshInto(worker: ServiceWorker): Promise<void> {
  if (worker.state === "installed") {
    const takenOver = new Promise((resolve) =>
      navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
    );
    worker.postMessage({ type: "SKIP_WAITING" });
    await Promise.race([takenOver, new Promise((resolve) => setTimeout(resolve, 3000))]);
  }
  window.location.reload();
}

const refill = (worker: ServiceWorker) =>
  new Promise<boolean>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (event) => resolve(event.data === true);
    setTimeout(resolve, 60_000, false);
    worker.postMessage({ type: "REFILL" }, [port2]);
  });

/** Removes downloaded app files only. Throws when offline, having removed nothing. */
export async function clearAppCache(): Promise<void> {
  // The answer proves we are online, and its header empties the browser's own cache of this site
  const answer = await fetch("/clear-cache.txt", { cache: "no-store", signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!answer?.ok) throw new Error("You are offline. Nothing was removed.");
  await answer.text().catch(() => {}); // read to the end, or the browser counts it as cancelled

  const active = (await navigator.serviceWorker?.getRegistration())?.active;
  const build = answer.headers.get(BUILD_HEADER);
  if (!active || !build) {
    const names = "caches" in window ? await caches.keys() : [];
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name)));
    return;
  }
  // The worker downloads everything again before it removes the old copies. If the site has a newer
  // build, this page's files are gone from it: get the new ones, and Refresh removes the old.
  const done = workerBuild(active) === build ? await refill(active) : await workerFor(build);
  if (!done) throw new Error("The files could not be downloaded again. Nothing was removed.");
}
