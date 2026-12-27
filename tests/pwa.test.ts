import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";
import { installWay, isIos, nextLook } from "@/lib/pwa";

describe("how to install", () => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15";
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";

  it("tells an iPad from a Mac by its touch screen", () => {
    expect(isIos(IPHONE, 5)).toBe(true);
    expect(isIos(MAC, 5)).toBe(true);
    expect(isIos(MAC, 0)).toBe(false);
    expect(isIos("Mozilla/5.0 (Linux; Android 15) Chrome/140", 5)).toBe(false);
  });

  it("offers the browser's window first, the Share steps on iOS, and nothing once installed", () => {
    expect(installWay({ installed: false, offered: true, ios: false })).toBe("prompt");
    expect(installWay({ installed: false, offered: false, ios: true })).toBe("ios");
    expect(installWay({ installed: false, offered: false, ios: false })).toBe("none");
    expect(installWay({ installed: true, offered: true, ios: true })).toBe("none");
  });
});

describe("when to look for a new version", () => {
  const minutes = (failures: number, shown = false) => nextLook(failures, shown) / 60_000;
  it("waits longer after every failure, and looks sooner while a message is shown", () => {
    expect([0, 1, 2, 3, 4, 5, 50].map((n) => minutes(n))).toEqual([30, 2, 4, 8, 16, 30, 30]);
    expect(minutes(0, true)).toBe(5);
  });
});

/** Runs the real public/sw.js against a small stand-in for the browser. */
const ORIGIN = "https://dayfold.test";
type Stored = Map<string, Map<string, Response>>;
/** "broken": storage throws. "hanging": it never answers. "full": it can be read, but not written. */
type Disk = "fine" | "broken" | "hanging" | "full";
const SECOND = 20; // the worker's clock, so nobody waits for real seconds
const seconds = (n: number) => new Promise((done) => setTimeout(done, n * SECOND));

function worker(build: string, stores: Stored, network: (path: string) => Response | Promise<Response>, { held = [] as string[], disk = "fine" as Disk, delay = 0, file = "public/sw.js" } = {}) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const path = (of: string | { url: string }) => new URL(typeof of === "string" ? of : of.url, ORIGIN).pathname;
  const trouble = async () => {
    if (disk === "broken") throw new Error("storage failed");
    if (disk === "hanging") await new Promise(() => {});
    if (delay) await seconds(delay); // each read of a slow disk
  };
  const open = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      match: async (of: string) => store.get(path(of))?.clone(),
      put: async (of: string, response: Response) => {
        if (disk === "full") throw new Error("QuotaExceededError");
        store.set(path(of), response);
      },
      delete: async (of: string | { url: string }) => store.delete(path(of)),
      keys: async () => [...store.keys()].map((key) => ({ url: ORIGIN + key })),
    };
  };
  const asked: string[] = [];
  const calls: string[] = [];
  const self = {
    location: { href: `${ORIGIN}/sw.js?v=${build}`, origin: ORIGIN },
    navigator: { locks: { query: async () => ({ held: held.map((name) => ({ name })) }) } },
    clients: { claim: async () => {} },
    skipWaiting: () => calls.push("skipWaiting"),
    registration: { unregister: async () => calls.push("unregister") },
    addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
  };
  runInNewContext(readFileSync(file, "utf8"), {
    self,
    URL,
    Response,
    TypeError,
    setTimeout: (run: () => void, time: number, value?: unknown) => setTimeout(run, (time / 1000) * SECOND, value),
    caches: {
      open: async (name: string) => {
        await trouble();
        return open(name);
      },
      keys: async () => {
        await trouble();
        return [...stores.keys()];
      },
      delete: async (name: string) => stores.delete(name),
      match: async (of: string, { cacheName }: { cacheName?: string } = {}) => {
        await trouble();
        if (cacheName) return stores.get(cacheName)?.get(path(of))?.clone();
        for (const store of stores.values()) if (store.has(path(of))) return store.get(path(of))!.clone();
      },
    },
    fetch: async (of: string | { url: string }, init: RequestInit = {}) => {
      asked.push(path(of));
      if (path(of) === "/" && init.redirect) calls.push(`redirect: ${init.redirect}`);
      return network(path(of));
    },
  });

  const send = async (type: string, event: object = {}) => {
    const waits: Promise<unknown>[] = [];
    handlers[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p), ...event });
    await Promise.all(waits);
  };
  /** The worker's answer, or undefined when it leaves the request to the browser. */
  const request = async (url: string, { method = "GET", mode = "no-cors", headers = {} } = {}) => {
    let answer: Promise<Response> | undefined;
    const waits: Promise<unknown>[] = [];
    handlers.fetch({
      request: { url: new URL(url, ORIGIN).href, method, mode, headers: new Headers(headers) },
      respondWith: (response: Promise<Response>) => (answer = response),
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    const response = await answer;
    if (disk !== "hanging") await Promise.all(waits); // that work never ends
    return response;
  };
  const listens = (type: string) => type in handlers;
  return { send, request, listens, asked, calls };
}

const chunk = (build: string) => `/_next/static/chunks/page-${build}.js`;
const secret = (build: string) => `/_next/static/chunks/firebase-${build}.js`;
const tabIcons = ["/icons/icon-32.png", "/icons/icon.svg"];
const site = (build: string) => (path: string) => {
  const list = { files: [chunk(build), "/covers/a.webp"], extras: { account: [secret(build)], pdf: [] } };
  if (path === "/") return new Response(`page ${build}`, { headers: { "x-dayfold-build": build } });
  if (path === `/_next/static/${build}/app-files.json`) return Response.json(list);
  const known = [...list.files, ...tabIcons, secret(build), "/pdfjs/pdf.worker.min.mjs"];
  return known.includes(path) ? new Response(`${path} of ${build}`) : new Response("gone", { status: 404 });
};
const down = () => Promise.reject(new TypeError("Failed to fetch"));

describe("public/sw.js", () => {
  let stores: Stored;
  beforeEach(() => {
    stores = new Map();
  });

  it("leaves everything but the app's own files to the browser", async () => {
    const sw = worker("a", stores, site("a"));
    await sw.send("install");
    for (const url of ["/api/push/send", "/sw.js", "/clear-cache.txt", "/__/auth/handler"]) {
      expect(await sw.request(url), url).toBeUndefined();
    }
    expect(await sw.request("https://firestore.googleapis.com/v1/x")).toBeUndefined();
    expect(await sw.request("https://lh3.googleusercontent.com/covers/a.webp")).toBeUndefined();
    expect(await sw.request("/api/x", { mode: "navigate" })).toBeUndefined();
    expect(await sw.request("/", { method: "HEAD" })).toBeUndefined();
    expect(await sw.request("/covers/a.webp", { headers: { range: "bytes=0-1" } })).toBeUndefined();
  });

  it("opens the page and its files with the network down", async () => {
    await worker("a", stores, site("a")).send("install");
    const sw = worker("a", stores, down);
    expect(await (await sw.request("/?x=1", { mode: "navigate" }))!.text()).toBe("page a");
    expect((await sw.request(chunk("a")))!.status).toBe(200);
    expect((await sw.request("/covers/a.webp"))!.status).toBe(200);
  });

  it("has the tab icons after a first visit that was cut short", async () => {
    await worker("a", stores, site("a")).send("install");
    const sw = worker("a", stores, down);
    for (const icon of tabIcons) expect((await sw.request(icon))!.status, icon).toBe(200);
  });

  it("installs without a tab icon that the site no longer has", async () => {
    const without = (path: string) => (tabIcons.includes(path) ? new Response("gone", { status: 404 }) : site("a")(path));
    await worker("a", stores, without).send("install");
    expect(await (await worker("a", stores, down).request("/", { mode: "navigate" }))!.text()).toBe("page a");
  });

  it("does not store errors, unknown files or another build's page", async () => {
    await worker("a", stores, site("a")).send("install");
    const before = [...stores.get("dayfold-a")!.keys()];
    const sw = worker("a", stores, site("b"));
    expect(await (await sw.request("/", { mode: "navigate" }))!.text()).toBe("page b");
    expect((await sw.request(chunk("b")))!.status).toBe(200);
    expect((await sw.request("/covers/missing.webp"))!.status).toBe(404);
    expect([...stores.get("dayfold-a")!.keys()]).toEqual(before);
    expect(await stores.get("dayfold-a")!.get("/")!.clone().text()).toBe("page a");
  });

  // A second script that failed to load once would be missing until the next release
  it("handles phone alerts in this one file", async () => {
    const sw = worker("a", stores, site("a"));
    await sw.send("install");
    expect(sw.listens("push")).toBe(true);
    expect(sw.listens("notificationclick")).toBe(true);
  });

  it("shows the stored page when the server answers with an error", async () => {
    await worker("a", stores, site("a")).send("install");
    const sw = worker("a", stores, () => new Response("oops", { status: 503 }));
    expect(await (await sw.request("/", { mode: "navigate" }))!.text()).toBe("page a");
  });

  it("does not install when the site has moved on or a file is missing", async () => {
    await expect(worker("a", stores, site("b")).send("install")).rejects.toThrow();
    const broken = (path: string) => (path === chunk("a") ? new Response("", { status: 500 }) : site("a")(path));
    await expect(worker("a", stores, broken).send("install")).rejects.toThrow();
    expect(stores.size).toBe(0);
  });

  it("stores sign-in code only once used, and then brings it along to a new build", async () => {
    const a = worker("a", stores, site("a"));
    await a.send("install");
    expect(stores.get("dayfold-a")!.has(secret("a"))).toBe(false);
    await a.send("message", { data: { type: "HELLO", files: [secret("a"), "/pdfjs/pdf.worker.min.mjs", "/api/x"] } });
    expect(stores.get("dayfold-a")!.has(secret("a"))).toBe(true);
    expect(stores.get("dayfold-a")!.has("/api/x")).toBe(false);
    await worker("b", stores, site("b")).send("install");
    expect([...stores.get("dayfold-b")!.keys()]).toEqual(expect.arrayContaining([secret("b"), "/pdfjs/pdf.worker.min.mjs"]));
  });

  describe("a kept PDF", () => {
    const code = "/_next/static/chunks/pdf.js";
    const reader = "/pdfjs/pdf.worker.min.mjs";
    // What only a later page may ask for, by then perhaps offline
    const later = [
      "/pdfjs/wasm/jbig2_nowasm_fallback.js",
      "/pdfjs/wasm/openjpeg_nowasm_fallback.js",
      "/pdfjs/standard_fonts/FoxitSymbol.pfb",
      "/pdfjs/standard_fonts/FoxitDingbats.pfb",
    ];
    const withPdf = (path: string) => {
      if (path.endsWith("/app-files.json")) return Response.json({ files: [chunk("a")], extras: { account: [], pdf: [code] } });
      return path === code || path.startsWith("/pdfjs/") ? new Response(path) : site("a")(path);
    };
    const paths = () => [...stores.get("dayfold-a")!.keys()];

    it("brings the decoders for its scanned pages along as soon as it is added, and not before", async () => {
      const sw = worker("a", stores, withPdf);
      await sw.send("install");
      await sw.send("message", { data: { type: "HELLO", files: [chunk("a")] } });
      expect(paths().filter((path) => path.startsWith("/pdfjs/"))).toEqual([]);
      await sw.request(reader);
      expect(paths()).toEqual(expect.arrayContaining([reader, ...later]));
      const offline = worker("a", stores, down);
      for (const path of later) expect((await offline.request(path))!.status, path).toBe(200);
    });

    it("gets what is missing at the next start, when it was added before", async () => {
      const sw = worker("a", stores, withPdf);
      await sw.send("install");
      await sw.send("message", { data: { type: "HELLO", files: [code] } });
      expect(paths()).toEqual(expect.arrayContaining([reader, ...later]));
    });
  });

  it("removes old builds on activate, but not one a tab still runs, nor another app's cache", async () => {
    for (const build of ["a", "b"]) await worker(build, stores, site(build)).send("install");
    stores.set("other-app", new Map());
    const c = worker("c", stores, site("c"), { held: ["dayfold-b"] });
    await c.send("install");
    await c.send("activate");
    expect([...stores.keys()].sort()).toEqual(["dayfold-b", "dayfold-c", "other-app"]);
    expect((await c.request(chunk("b")))!.status).toBe(200);
  });

  it("clears by downloading everything again first, and keeps the old files if that fails", async () => {
    await worker("a", stores, site("a")).send("install");
    stores.get("dayfold-a")!.set(chunk("a"), new Response("damaged"));
    const answers: boolean[] = [];
    const ports = [{ postMessage: (ok: boolean) => answers.push(ok) }];
    await worker("a", stores, down).send("message", { data: { type: "REFILL" }, ports });
    expect(await stores.get("dayfold-a")!.get(chunk("a"))!.clone().text()).toBe("damaged");
    await worker("a", stores, site("a")).send("message", { data: { type: "REFILL" }, ports });
    expect(await stores.get("dayfold-a")!.get(chunk("a"))!.clone().text()).toBe(`${chunk("a")} of a`);
    expect(answers).toEqual([false, true]);
  });

  describe("when storage fails", () => {
    const text = async (response: Response | undefined) => response?.text();

    it.each(["broken", "hanging"] as const)("shows everybody online the site as if nothing was stored: %s", async (disk) => {
      await worker("a", stores, site("a")).send("install");
      const sw = worker("a", stores, site("a"), { disk });
      const page = sw.request("/", { mode: "navigate" });
      expect(await text(await page)).toBe("page a");
      expect(await text(await sw.request(chunk("a")))).toBe(`${chunk("a")} of a`);
      expect((await sw.request("/covers/a.webp"))!.status).toBe(200);
    });

    it("gives up on storage that hangs, also with the network down", async () => {
      const sw = worker("a", stores, down, { disk: "hanging" });
      await expect(sw.request("/", { mode: "navigate" })).rejects.toThrow("Failed to fetch");
      await expect(sw.request(chunk("a"))).rejects.toThrow("Failed to fetch");
    });

    it.each([1.7, 3.5, 8])("waits for storage that is only slow when there is no network: %s seconds a read", async (delay) => {
      await worker("a", stores, site("a")).send("install");
      const sw = worker("a", stores, down, { delay });
      expect(await text(await sw.request("/", { mode: "navigate" }))).toBe("page a");
      expect(await text(await sw.request(chunk("a")))).toBe(`${chunk("a")} of a`);
      expect((await sw.request("/covers/a.webp"))!.status).toBe(200);
    });

    it.each([
      [4, "live"],
      [14, "stored"],
    ])("shows whichever comes first when both are slow: a network of %s seconds, the %s copy", async (time, shown) => {
      await worker("a", stores, site("a")).send("install");
      for (const path of ["/", chunk("a"), "/covers/a.webp"]) stores.get("dayfold-a")!.set(path, new Response("stored"));
      const slow = async () => {
        await seconds(time);
        return new Response("live", { headers: { "x-dayfold-build": "a" } });
      };
      const sw = worker("a", stores, slow, { delay: 9 });
      expect(await text(await sw.request("/", { mode: "navigate" }))).toBe(shown);
      expect(await text(await sw.request("/covers/a.webp"))).toBe(shown);
      expect(await text(await sw.request(chunk("a")))).toBe(shown);
    });

    it("does not hold up the site's own error for long", async () => {
      const sw = worker("a", stores, () => new Response("oops", { status: 503 }), { disk: "hanging" });
      const start = Date.now();
      expect((await sw.request("/", { mode: "navigate" }))!.status).toBe(503);
      expect((Date.now() - start) / SECOND).toBeLessThan(10);
    });

    it("loses nothing when the disk is full while clearing, and says it did not work", async () => {
      await worker("a", stores, site("a")).send("install");
      const before = [...stores.get("dayfold-a")!.keys()];
      const answers: boolean[] = [];
      const ports = [{ postMessage: (ok: boolean) => answers.push(ok) }];
      await worker("a", stores, site("a"), { disk: "full" }).send("message", { data: { type: "REFILL" }, ports });
      expect(answers).toEqual([false]);
      expect([...(stores.get("dayfold-a")?.keys() ?? [])]).toEqual(before);
      const sw = worker("a", stores, down);
      expect(await text(await sw.request("/", { mode: "navigate" }))).toBe("page a");
    });

    it("leaves no half build behind when the disk is full at the first visit", async () => {
      await expect(worker("a", stores, site("a"), { disk: "full" }).send("install")).rejects.toThrow();
      expect(stores.size).toBe(0);
    });

    it("fills a cache that the browser emptied", async () => {
      const sw = worker("a", stores, site("a"));
      await sw.send("install");
      const before = [...stores.get("dayfold-a")!.keys()].sort();
      stores.clear();
      await sw.send("message", { data: { type: "HELLO", files: [] } });
      expect([...(stores.get("dayfold-a")?.keys() ?? [])].sort()).toEqual(before);
    });
  });

  describe("when the network is slow", () => {
    const slow = (network: (path: string) => Response) => async (path: string) => {
      if (path === "/") await seconds(4);
      return network(path);
    };
    const load = async (sw: ReturnType<typeof worker>) => (await sw.request("/", { mode: "navigate" }))!.text();

    it.each([
      ["in time", (network: (path: string) => Response) => network, "old release"],
      ["late", slow, "page a"],
    ])("removes itself when the site has no worker any more, and says so %s", async (_, speed, shown) => {
      await worker("a", stores, site("a")).send("install");
      stores.set("other-app", new Map());
      const sw = worker("a", stores, speed(() => new Response("old release")));
      expect(await load(sw)).toBe(shown);
      expect(sw.calls).toContain("unregister");
      expect([...stores.keys()]).toEqual(["other-app"]);
    });

    it("shows the site's newer page at the next load, whole, even if the stored one never registers it", async () => {
      await worker("a", stores, site("a")).send("install");
      const sw = worker("a", stores, slow(site("b")));
      expect(await load(sw)).toBe("page a");
      expect(await load(sw)).toBe("page b");
      const offline = worker("a", stores, down);
      expect(await load(offline)).toBe("page b");
      expect(await (await offline.request(chunk("b")))!.text()).toBe(`${chunk("b")} of b`);
      expect(sw.calls).not.toContain("unregister");
    });

    it("goes back to its own page when the newer build was taken back", async () => {
      await worker("a", stores, site("a")).send("install");
      await load(worker("a", stores, slow(site("b"))));
      const sw = worker("a", stores, slow(site("a")));
      expect(await load(sw)).toBe("page b");
      expect(await load(sw)).toBe("page a");
    });
  });

  it("hands a redirect back to the browser as it is", async () => {
    await worker("a", stores, site("a")).send("install");
    const redirect = { type: "opaqueredirect", status: 0, ok: false } as Response;
    const sw = worker("a", stores, () => redirect);
    expect(await sw.request("/", { mode: "navigate" })).toBe(redirect);
    expect(sw.calls).toContain("redirect: manual");
    expect(sw.calls).not.toContain("unregister");
  });
});

describe("scripts/sw-off.js", () => {
  const file = "scripts/sw-off.js";
  it("takes over at once, deletes only Dayfold's files and unregisters", async () => {
    const stores: Stored = new Map([["dayfold-a", new Map()], ["dayfold-b", new Map()], ["other-app", new Map()]]);
    const off = worker("a", stores, down, { file });
    await off.send("install");
    await off.send("activate");
    expect(off.calls).toEqual(["skipWaiting", "unregister"]);
    expect([...stores.keys()]).toEqual(["other-app"]);
  });

  it("unregisters even when storage fails", async () => {
    const off = worker("a", new Map(), down, { file, disk: "broken" });
    await off.send("activate").catch(() => {});
    expect(off.calls).toEqual(["unregister"]);
  });
});
