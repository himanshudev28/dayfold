/** The phone-alert sender with Google, Firestore and the push services played by a fake fetch. The claim itself is tested on the emulator, in tests/rules. */
import { createECDH, createPublicKey, createVerify, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { POST } from "@/app/api/push/send/route";
import { isPushService, readConfig, sendDue, type PushConfig } from "@/lib/push/server";

const NOW = Date.UTC(2026, 11, 27, 9, 0);
const MIN = 60_000;
const vapid = generateVAPIDKeys();
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = google.privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const env = {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "demo", client_email: "sender@demo", private_key: pem }, null, 2),
  VAPID_PRIVATE_KEY: vapid.privateKey,
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: vapid.publicKey,
  VERCEL_PROJECT_PRODUCTION_URL: "dayfold.example",
};
const config = readConfig(env) as PushConfig;
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("settings", () => {
  it("reads all three, spaces around a pasted key included", () => {
    expect(config).toMatchObject({ project: "demo", vapid: { subject: "https://dayfold.example" } });
    expect(readConfig({ ...env, VAPID_PRIVATE_KEY: ` ${vapid.privateKey}\n` })).toEqual(config);
  });

  it("names what is missing or wrong, never the value", () => {
    expect(readConfig({})).toBe("not set: FIREBASE_SERVICE_ACCOUNT, VAPID_PRIVATE_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY");
    for (const wrong of [
      { VAPID_PRIVATE_KEY: " " }, { VAPID_PRIVATE_KEY: "abc" }, { VAPID_PRIVATE_KEY: generateVAPIDKeys().privateKey },
      { FIREBASE_SERVICE_ACCOUNT: "{oops" }, { FIREBASE_SERVICE_ACCOUNT: "null" },
      { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "../x", client_email: "e", private_key: pem }) },
    ]) {
      const said = readConfig({ ...env, ...wrong });
      expect(said).toEqual(expect.any(String));
      expect(said).not.toMatch(/PRIVATE KEY-|oops|abc|\.\.\//);
    }
  });
});

it("calls real push services only", () => {
  for (const good of [
    "https://fcm.googleapis.com/fcm/send/a:b", "https://web.push.apple.com/Q", "https://updates.push.services.mozilla.com/wpush/v2/g",
    "https://wns2-par02p.notify.windows.com/w/?token=B%2b", "https://fcm.googleapis.com:443/x",
  ]) expect(isPushService(good), good).toBe(true);
  for (const bad of [
    "", "x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://a:b@fcm.googleapis.com/x",
    "https://fcm.googleapis.com@evil.example/x", "https://fcm.googleapis.com.evil.example/x", "https://evil.example/fcm.googleapis.com",
    "https://evil.notify.windows.com.example/x", "https://a.b.notify.windows.com/x", "https://notify.windows.com/x",
    "https://127.0.0.1/x", "https://169.254.169.254/latest", "https://[::1]/x", "file:///etc/passwd",
  ]) expect(isPushService(bad), bad).toBe(false);
});

/** One browser: it can open what is sent to it. */
const browser = createECDH("prime256v1");
browser.generateKeys();
const auth = Buffer.alloc(16, 5);
const ece = createRequire(createRequire(import.meta.url).resolve("web-push"))("http_ece");
const open = (body: Buffer) =>
  JSON.parse(ece.decrypt(body, { version: "aes128gcm", privateKey: browser, authSecret: auth.toString("base64url") }).toString());

const item = (n: number, over: Record<string, object> = {}) => ({
  mapValue: {
    fields: {
      id: { stringValue: `block:${n}` }, at: { integerValue: String(NOW + n * MIN) }, kind: { stringValue: "block" },
      title: { stringValue: `Gym ₹${n}` }, body: { stringValue: "At 9:30" }, ...over,
    },
  },
});
interface Device {
  items: object[];
  endpoint?: string;
  p256dh?: string;
  /** The app saves a new list right after the claim. */
  saved?: boolean;
}

/** Plays the outside world for some devices, and keeps a record. */
function world(devices: Record<string, Device>, answer: (url: string, attempt: number) => number | Error = () => 201) {
  const log = {
    token: null as URLSearchParams | null, pushes: [] as { url: string; init: RequestInit }[],
    commits: {} as Record<string, { nextAt: object; items: { arrayValue: { values: object[] } } }>, putBack: [] as string[], deleted: [] as string[], query: null as unknown,
  };
  const fake = async (url: string, init: RequestInit) => {
    if (url === "https://oauth2.googleapis.com/token") {
      log.token = init.body as URLSearchParams;
      return Response.json({ access_token: "pass" });
    }
    if (url.startsWith("https://firestore.googleapis.com/v1/projects/demo/databases/(default)/documents")) {
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer pass");
      const id = url.split("/pushDevices/")[1];
      if (url.endsWith(":runQuery")) {
        log.query = JSON.parse(init.body as string).structuredQuery;
        const names = Object.keys(devices).map((d) => ({ document: { name: `projects/demo/databases/(default)/documents/pushDevices/${d}` } }));
        return Response.json(names.length ? names : [{ readTime: "x" }]);
      }
      if (url.endsWith(":commit")) {
        const { update, delete: gone, currentDocument } = JSON.parse(init.body as string).writes[0];
        const device = (gone ?? update.name).split("/pushDevices/")[1];
        // The first write is the claim; any later one must stand on it
        expect(currentDocument.updateTime).toBe(log.commits[device] ? "v2" : "v1");
        if (log.commits[device] && devices[device].saved) return Response.json({ error: {} }, { status: 400 });
        if (gone) log.deleted.push(device);
        else if (log.commits[device]) log.putBack.push(device);
        if (update) log.commits[device] = update.fields;
        return Response.json({ writeResults: [gone ? {} : { updateTime: "v2" }], commitTime: "v3" });
      }
      const d = devices[id];
      return Response.json({
        name: url.split("/v1/")[1], updateTime: "v1",
        fields: {
          endpoint: { stringValue: d.endpoint ?? `https://fcm.googleapis.com/${id}` },
          p256dh: { stringValue: d.p256dh ?? browser.getPublicKey("base64url") }, auth: { stringValue: auth.toString("base64url") },
          items: { arrayValue: d.items.length ? { values: d.items } : {} }, nextAt: { integerValue: String(NOW) },
        },
      });
    }
    log.pushes.push({ url, init });
    const result = answer(url, log.pushes.filter((p) => p.url === url).length);
    if (result instanceof Error) throw result;
    return new Response(null, { status: result, headers: result === 302 ? { location: "https://evil.example/" } : {} });
  };
  return { log, run: () => sendDue(config, { now: NOW, fetch: fake as typeof fetch }) };
}

describe("a run", () => {
  it("signs in to Google with the service key", async () => {
    const { log, run } = world({});
    expect(await run()).toMatchObject({ devices: 0, sent: 0 });
    const [head, claims, signature] = log.token!.get("assertion")!.split(".");
    expect(createVerify("RSA-SHA256").update(`${head}.${claims}`).verify(google.publicKey, signature, "base64url")).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({
      iss: "sender@demo", scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token",
      iat: NOW / 1000, exp: NOW / 1000 + 600,
    });
    expect(log.query).toMatchObject({
      limit: 100,
      where: { fieldFilter: { field: { fieldPath: "nextAt" }, op: "LESS_THAN_OR_EQUAL", value: { integerValue: String(NOW) } } },
    });
  });

  it("sends a message the phone can open, signed with our key", async () => {
    const { log, run } = world({ a: { items: [item(0)] } });
    expect(await run()).toMatchObject({ sent: 1 });
    const { init } = log.pushes[0];
    expect(open(init.body as Buffer)).toEqual({ id: "block:0", kind: "block", title: "Gym ₹0", body: "At 9:30" });
    expect(init).toMatchObject({ redirect: "manual", method: "POST", headers: { TTL: 3600, Urgency: "high", "Content-Encoding": "aes128gcm" } });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const [, jwt, key] = /^vapid t=(.+), k=(.+)$/.exec((init.headers as Record<string, string>).Authorization)!;
    expect(key).toBe(vapid.publicKey);
    const point = Buffer.from(key, "base64url");
    const publicKey = createPublicKey({
      key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") }, format: "jwk",
    });
    const [head, claims, signature] = jwt.split(".");
    expect(createVerify("SHA256").update(`${head}.${claims}`).verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, signature, "base64url")).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "https://dayfold.example" });
  });

  it("drops what is over an hour late or malformed, and keeps the future", async () => {
    const { log, run } = world({
      a: {
        items: [
          item(45), item(-60), item(-61), item(15), item(1, { title: { stringValue: "x".repeat(81) } }), item(2, { body: { stringValue: "x".repeat(161) } }),
          item(3, { at: { stringValue: "x" } }), item(4, { title: { integerValue: "4" } }), { stringValue: "junk" },
        ],
      },
    });
    expect(await run()).toMatchObject({ sent: 1, dropped: 6 });
    expect(open(log.pushes[0].init.body as Buffer).id).toBe("block:-60");
    expect(log.commits.a).toEqual({ items: { arrayValue: { values: [item(15), item(45)] } }, nextAt: { integerValue: String(NOW + 15 * MIN) } });
  });

  it("sends ten at most to one device and leaves the rest due", async () => {
    const { log, run } = world({ a: { items: Array.from({ length: 13 }, (_, i) => item(i - 13)) } });
    expect(await run()).toMatchObject({ sent: 10 });
    expect(log.commits.a.items.arrayValue.values).toHaveLength(3);
    expect(log.commits.a.nextAt).toEqual({ integerValue: String(NOW - 3 * MIN) });
  });

  it("tries once more when a service is busy, and never for ever", async () => {
    const { log, run } = world(
      { a: { items: [item(0)] }, b: { items: [item(0)] }, c: { items: [item(0)] }, d: { items: [item(0)] } },
      (url, attempt) => (url.endsWith("a") ? (attempt === 1 ? 503 : 201) : url.endsWith("b") ? 429 : url.endsWith("c") ? 400 : new Error("slow")),
    );
    expect(await run()).toMatchObject({ sent: 1, retry: 2, failed: { 429: 1, 400: 1, "no answer": 1 } });
    // One more try for the busy ones, none for the silent one: it may have arrived
    expect(log.pushes.map((p) => p.url.slice(-1)).sort().join("")).toBe("aabbcd");
    expect(log.putBack.sort()).toEqual(["b", "d"]);
    expect(log.commits.b).toEqual({ items: { arrayValue: { values: [item(0)] } }, nextAt: { integerValue: String(NOW) } });
    expect(log.commits.a.nextAt).toEqual({ nullValue: null });
    expect(log.commits.c.nextAt).toEqual({ nullValue: null });
  });

  it("puts back only what failed, before what is still to come", async () => {
    let n = 0;
    const { log, run } = world({ a: { items: [item(-20), item(-10), item(30)] } }, () => [201, 503, 503][n++]);
    expect(await run()).toMatchObject({ sent: 1, retry: 1 });
    expect(log.commits.a).toEqual({ items: { arrayValue: { values: [item(-10), item(30)] } }, nextAt: { integerValue: String(NOW - 10 * MIN) } });
  });

  it("leaves alone a list the app has saved since the claim", async () => {
    const { log, run } = world({ busy: { items: [item(0)], saved: true }, gone: { items: [item(0)], saved: true } }, (url) => (url.endsWith("busy") ? 503 : 410));
    expect(await run()).toMatchObject({ retry: 0, removed: 0 });
    expect([...log.putBack, ...log.deleted]).toEqual([]);
  });

  it("starts no device when signing in took too long", async () => {
    let clock = 0;
    vi.spyOn(Date, "now").mockImplementation(() => (clock += 13_000));
    const { log, run } = world({ a: { items: [item(0)] } });
    expect(await run()).toMatchObject({ devices: 1, sent: 0 });
    expect(log.commits).toEqual({});
  });

  it("deletes a device that is gone, and one bad device stops nobody", async () => {
    const { log, run } = world(
      {
        gone: { items: [item(0), item(-1)] }, old: { items: [item(0)] }, keys: { items: [item(0)], p256dh: "AAAA" },
        evil: { items: [item(0)], endpoint: "https://169.254.169.254/latest" }, moved: { items: [item(0)] }, good: { items: [item(0)] },
      },
      (url) => (url.endsWith("gone") ? 410 : url.endsWith("old") ? 404 : url.endsWith("moved") ? 302 : 201),
    );
    expect(await run()).toEqual({
      devices: 6, sent: 1, retry: 0, dropped: 0, removed: 2, skipped: 0, failed: { "bad device keys": 1, "refused address": 1, 302: 1 },
    });
    expect(log.deleted.sort()).toEqual(["gone", "old"]);
    expect(log.pushes.every((p) => p.url.startsWith("https://fcm.googleapis.com/"))).toBe(true);
  });
});

describe("the route", () => {
  const scheduled = () => new Request("https://dayfold.example/api/push/send", { method: "POST", headers: { "ce-type": "com.vercel.schedule.v1beta" } });
  const calls = () => vi.spyOn(globalThis, "fetch");

  it("does nothing outside Vercel, even for a forged header", async () => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    vi.stubEnv("VERCEL", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = calls();
    expect((await POST(scheduled())).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("is not there for anybody but the scheduler", async () => {
    vi.stubEnv("VERCEL", "1");
    const fetch = calls();
    expect((await POST(new Request("https://dayfold.example/api/push/send", { method: "POST" }))).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does nothing and says so when a setting is missing", async () => {
    for (const name of Object.keys(env)) vi.stubEnv(name, "");
    vi.stubEnv("VERCEL", "1");
    const fetch = calls();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await POST(scheduled());
    expect(res.status).toBe(200);
    expect((await res.json()).off).toContain("not set: FIREBASE_SERVICE_ACCOUNT");
    expect(warn).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("logs a failure without any detail that is private", async () => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    vi.stubEnv("VERCEL", "1");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    calls().mockRejectedValueOnce(new Error("cannot reach sender@demo")).mockResolvedValueOnce(new Response("sender@demo", { status: 401 }));
    expect((await POST(scheduled())).status).toBe(500);
    expect((await POST(scheduled())).status).toBe(500);
    expect(error.mock.calls).toEqual([
      ["Phone alerts failed: no answer, or a bad key"], ["Phone alerts failed: Google sign-in answered 401"],
    ]);
  });
});

describe("phone alerts in public/sw.js", () => {
  const origin = "https://dayfold.example";
  function worker(windows: object[] = []) {
    const on: Record<string, (event: object) => void> = {};
    const showNotification = vi.fn();
    const openWindow = vi.fn();
    const self = {
      addEventListener: (type: string, f: never) => (on[type] = f), registration: { showNotification },
      location: { origin, href: `${origin}/sw.js?v=a` }, clients: { matchAll: async () => windows, openWindow },
    };
    runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL });
    const fire = async (type: string, event: object) => {
      let done: unknown;
      on[type]({ ...event, waitUntil: (p: unknown) => (done = p) });
      await done;
    };
    return { fire, showNotification, openWindow };
  }
  const click = (kind?: unknown) => ({ notification: { close: vi.fn(), data: kind === undefined ? undefined : { kind } } });

  it("always shows something", async () => {
    const { fire, showNotification } = worker();
    await fire("push", { data: { json: () => ({ id: "bill:1", kind: "bill", title: "Rent", body: "₹900" }) } });
    await fire("push", { data: null });
    await fire("push", { data: { json: () => { throw new Error("not json"); } } });
    await fire("push", { data: { json: () => null } });
    expect(showNotification).toHaveBeenCalledTimes(4);
    expect(showNotification.mock.calls[0]).toMatchObject([
      "Rent", { body: "₹900", tag: "bill:1", icon: "/icons/icon-192.png", badge: "/icons/badge.png", data: { kind: "bill" } },
    ]);
    expect(showNotification.mock.calls[1][0]).toBe("Dayfold");
  });

  it("opens the view that fits, on this site only", async () => {
    const { fire, openWindow } = worker();
    for (const kind of ["bill", "birthday", "block", "water", "https://evil.example", "constructor", undefined]) await fire("notificationclick", click(kind));
    expect(openWindow.mock.calls.map(([url]) => url)).toEqual(
      ["#money", "#family", "#today", "#today", "#today", "#today", "#today"].map((view) => `${origin}/${view}`),
    );
  });

  it("uses the open window, and a new one when it cannot be moved", async () => {
    const navigate = vi.fn(async () => {});
    const page = { url: `${origin}/#today`, focus: async () => page, navigate };
    const one = worker([{ url: "https://evil.example/" }, page]);
    await one.fire("notificationclick", click("bill"));
    expect(navigate).toHaveBeenCalledWith(`${origin}/#money`);
    await one.fire("notificationclick", click("task"));
    expect(navigate).toHaveBeenCalledOnce(); // already there
    expect(one.openWindow).not.toHaveBeenCalled();
    navigate.mockRejectedValueOnce(new Error("not controlled"));
    await one.fire("notificationclick", click("bill"));
    expect(one.openWindow).toHaveBeenCalledWith(`${origin}/#money`);
  });
});
