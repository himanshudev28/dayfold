/* This device's subscription and its documents, against a stand-in browser and Firestore. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Doc = Record<string, unknown>;
const cloud = vi.hoisted(() => ({
  docs: {} as Record<string, Doc>,
  user: "alice",
  loads: 0,
  reads: 0,
  writes: [] as string[],
  offline: false,
  /** Runs once, between reading the list and the transaction. */
  meanwhile: null as null | (() => void),
  transactions: 0,
  /** While set, reading the list or running a transaction waits for it. */
  hang: null as null | { on: "list" | "transaction"; until: Promise<void> },
}));
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BAAB-_8";
});

vi.mock("../src/lib/cloud/client", () => ({
  cloudConfigured: () => true,
  getCloud: async () => {
    cloud.loads++;
    return { db: {} };
  },
}));
vi.mock("firebase/firestore", () => {
  const denied = () => Object.assign(new Error("denied"), { code: "permission-denied" });
  const snap = (id: string) => ({ id, ref: { id }, data: () => structuredClone(cloud.docs[id]) });
  return {
    doc: (_db: unknown, _folder: string, id: string) => ({ id }),
    collection: () => ({}),
    where: (_f: string, _op: string, uid: string) => uid,
    query: (_c: unknown, uid: string) => uid,
    getDocsFromServer: async (uid: string) => {
      if (cloud.offline) throw new Error("offline");
      if (uid !== cloud.user) throw denied();
      cloud.reads++;
      if (cloud.hang?.on === "list") await cloud.hang.until;
      const docs = Object.keys(cloud.docs).filter((id) => cloud.docs[id].uid === uid).map(snap);
      cloud.meanwhile?.();
      cloud.meanwhile = null;
      return { docs };
    },
    // The same checks as the rules: only your own documents
    runTransaction: async (_db: unknown, work: (t: unknown) => Promise<unknown>) => {
      if (cloud.offline) throw new Error("offline");
      cloud.transactions++;
      if (cloud.hang?.on === "transaction") await cloud.hang.until;
      const mine = (id: string) => {
        if (cloud.docs[id] && cloud.docs[id].uid !== cloud.user) throw denied();
      };
      return work({
        get: async ({ id }: { id: string }) => {
          mine(id);
          return snap(id);
        },
        set: ({ id }: { id: string }, doc: Doc) => {
          mine(id);
          if (doc.uid !== cloud.user || !/^[a-z]+_[0-4]$/.test(id) || !id.startsWith(`${doc.uid}_`)) throw denied();
          cloud.docs[id] = structuredClone(doc);
          cloud.writes.push(id);
        },
        delete: ({ id }: { id: string }) => {
          mine(id);
          delete cloud.docs[id];
          cloud.writes.push(`-${id}`);
        },
      });
    },
  };
});

import { phoneStatus, type PhoneFacts } from "../src/lib/push/client";
import * as device from "../src/lib/push/device";
import { DEFAULT_PREFS, getPrefs, setChannel, setKind, type NotifyPrefs } from "../src/lib/notify";
import { buildReminders, localZone } from "../src/lib/push/reminders";
import { createInitialState } from "../src/lib/seed";
import { memory } from "./helpers/cloud";

const NOW = new Date(2026, 11, 28, 7, 0).getTime();
const planner = () => createInitialState("2026-12-28");
const paid = () => {
  const s = planner();
  return { ...s, bills: s.bills.map((b) => ({ ...b, paid: true, paidMonth: "2026-12" })) };
};
const ON: NotifyPrefs = { ...DEFAULT_PREFS, phone: { ...DEFAULT_PREFS.phone, on: true } };

let store: ReturnType<typeof memory>;
let sub: null | { endpoint: string };
let made = 0;
let stuck = false;
let refuse = false;
let slow = 0;
let asked = 0;
const wrap = (s: { endpoint: string }) => ({
  endpoint: s.endpoint,
  toJSON: () => ({ endpoint: s.endpoint, keys: { p256dh: "pk", auth: "au" } }),
  unsubscribe: async () => {
    if (stuck) return false;
    sub = null;
    return true;
  },
});
const pushManager = {
  getSubscription: async () => sub && wrap(sub),
  subscribe: async (options: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => {
    asked++;
    if (refuse) throw new Error("no push service");
    if (slow) await new Promise((done) => setTimeout(done, slow));
    expect(options.userVisibleOnly).toBe(true);
    expect([...options.applicationServerKey]).toEqual([4, 0, 1, 251, 255]);
    sub ??= { endpoint: `https://push.test/${++made}` };
    return wrap(sub);
  },
};

// Loaded once beforehand: two first imports of a stand-in at the same time can get the real module
beforeAll(async () => void (await import("firebase/firestore")));
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  Object.assign(cloud, { docs: {}, user: "alice", loads: 0, reads: 0, writes: [], offline: false, meanwhile: null, transactions: 0, hang: null });
  [sub, made, stuck, refuse, slow] = [null, 0, false, false, 0];
  store = memory();
  store.setItem("dayfold_signed_in", "1");
  const registration = { pushManager };
  vi.stubGlobal("window", { localStorage: store });
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("navigator", {
    onLine: true,
    serviceWorker: { ready: Promise.resolve(registration), getRegistration: async () => registration },
  });
  setChannel("phone", false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("status", () => {
  const facts: PhoneFacts = {
    configured: true, device: "ios", supported: true, installed: true, signedIn: true, permission: "granted", subscribed: true,
  };
  it("goes from not set up to on", () => {
    expect(phoneStatus({ ...facts, configured: false, installed: false })).toBe("unavailable");
    // Safari has no push at all until the app is installed
    expect(phoneStatus({ ...facts, installed: false, supported: false })).toBe("install");
    expect(phoneStatus({ ...facts, supported: false })).toBe("unavailable");
    expect(phoneStatus({ ...facts, device: "phone", installed: false })).toBe("install");
    expect(phoneStatus({ ...facts, device: "phone", installed: false, supported: false })).toBe("unavailable");
    expect(phoneStatus({ ...facts, signedIn: false, permission: "denied" })).toBe("signin");
    expect(phoneStatus({ ...facts, permission: "denied" })).toBe("blocked");
    expect(phoneStatus({ ...facts, subscribed: false })).toBe("off");
    expect(phoneStatus({ ...facts, permission: "default" })).toBe("off");
    expect(phoneStatus(facts)).toBe("on");
    expect(phoneStatus({ ...facts, device: "desktop", installed: false })).toBe("on");
  });
});

describe("turning on and off", () => {
  it("saves exactly the agreed document", async () => {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    const kinds = ["block", "task", "bill", "birthday"];
    const items = buildReminders(planner(), NOW, kinds as never);
    expect(items.length).toBeGreaterThan(3);
    expect(cloud.docs).toEqual({
      alice_0: { uid: "alice", endpoint: "https://push.test/1", p256dh: "pk", auth: "au", kinds, zone: localZone(), items, nextAt: items[0].at, updatedAt: NOW },
    });
    expect(device.readRecord()).toEqual({ uid: "alice", id: "alice_0", endpoint: "https://push.test/1" });
    expect(getPrefs().phone.on).toBe(true);
  });

  it("takes a new address when the old one is not this account's", async () => {
    sub = { endpoint: "https://push.test/old" };
    cloud.docs.bob_0 = { uid: "bob", endpoint: "https://push.test/old" };
    await device.addThisDevice("alice", null, DEFAULT_PREFS);
    expect(cloud.docs.bob_0).toEqual({ uid: "bob", endpoint: "https://push.test/old" });
    expect(cloud.docs.alice_0).toMatchObject({ endpoint: "https://push.test/1", items: [], nextAt: null });
  });

  it("leaves nothing half on when it fails", async () => {
    cloud.offline = true;
    await expect(device.addThisDevice("alice", planner(), DEFAULT_PREFS)).rejects.toThrow();
    [cloud.offline, refuse] = [false, true];
    await expect(device.addThisDevice("alice", planner(), DEFAULT_PREFS)).rejects.toThrow("no push service");
    expect([sub, device.readRecord(), getPrefs().phone.on, cloud.docs]).toEqual([null, null, false, {}]);
  });

  it("one that finishes after we stopped waiting is undone", async () => {
    slow = 90_000;
    const result = device.addThisDevice("alice", planner(), DEFAULT_PREFS).catch((e: Error) => e.message);
    const before = asked;
    await vi.waitFor(() => expect(asked).toBeGreaterThan(before));
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await result).toBe("timeout");
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(cloud.writes).toHaveLength(2)); // saved, then deleted
    expect([sub, device.readRecord(), getPrefs().phone.on, cloud.docs]).toEqual([null, null, false, {}]);
  });

  it("turning off deletes the document and the subscription", async () => {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    expect(await device.removeThisDevice()).toBe(true);
    expect([sub, device.readRecord(), getPrefs().phone.on, cloud.docs]).toEqual([null, null, false, {}]);
  });

  it("one of the two is enough, neither is not", async () => {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    cloud.offline = stuck = true;
    expect(await device.removeThisDevice()).toBe(false);
    expect(getPrefs().phone.on).toBe(true);
    stuck = false;
    expect(await device.removeThisDevice()).toBe(true);
    expect([sub, device.readRecord()]).toEqual([null, null]);
  });

  it("a guest never loads Firebase", async () => {
    expect(await device.removeThisDevice()).toBe(true);
    store.setItem(device.DEVICE_KEY, JSON.stringify({ uid: "alice", id: "alice_0", endpoint: "https://push.test/1" }));
    store.removeItem("dayfold_signed_in"); // signed out by Google
    sub = { endpoint: "https://push.test/1" };
    expect(await device.removeThisDevice()).toBe(true);
    expect([sub, cloud.loads]).toEqual([null, 0]);
  });
});

describe("another person on the same device", () => {
  const signOut = () => store.removeItem("dayfold_signed_in");
  const endpoints = () => Object.fromEntries(Object.entries(cloud.docs).map(([id, d]) => [id, d.endpoint]));

  it("a different account never gets the earlier address, even without a sign-out", async () => {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    cloud.user = "bob";
    // Even if it somehow stood in this account too
    cloud.docs.bob_3 = { uid: "bob", endpoint: "https://push.test/1", updatedAt: 1 };
    await device.addThisDevice("bob", planner(), DEFAULT_PREFS);
    expect(sub).toEqual({ endpoint: "https://push.test/2" });
    expect(endpoints()).toEqual({ alice_0: "https://push.test/1", bob_3: "https://push.test/1", bob_0: "https://push.test/2" });
    expect(device.readRecord()).toEqual({ uid: "bob", id: "bob_0", endpoint: "https://push.test/2" });
  });

  it("alerts stay off when the earlier address cannot be dropped", async () => {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    [cloud.user, stuck] = ["bob", true];
    await expect(device.addThisDevice("bob", planner(), DEFAULT_PREFS)).rejects.toThrow("still subscribed");
    expect(Object.keys(cloud.docs)).toEqual(["alice_0"]);
  });

  it("signing out offline kills the address though the document stays", async () => {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    cloud.offline = true;
    expect(await device.removeThisDevice()).toBe(true);
    expect([sub, device.readRecord(), getPrefs().phone.on]).toEqual([null, null, false]);
    expect(endpoints()).toEqual({ alice_0: "https://push.test/1" });
    signOut();
    [cloud.offline, cloud.user] = [false, "bob"];
    store.setItem("dayfold_signed_in", "1");
    await device.addThisDevice("bob", planner(), DEFAULT_PREFS);
    expect(cloud.docs.bob_0.endpoint).toBe("https://push.test/2");
  });

  describe("signing out while the server does not answer", () => {
    // Let go afterwards, so that one failure here does not hang the tests that follow
    let release = () => {};
    let never: Promise<void>;
    beforeEach(() => { never = new Promise((done) => (release = done)); });
    afterEach(() => release());
    const wait = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

    it("a check that hangs delays neither the address nor, for long, the sign-out", async () => {
      await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
      cloud.hang = { on: "list", until: never };
      const check = device.syncDevices("alice", planner()).catch((e: Error) => e.message);
      await vi.waitFor(() => expect(cloud.reads).toBe(2));
      let answer: boolean | null = null;
      void device.removeThisDevice().then((ok) => (answer = ok));
      await wait(1);
      expect([sub, answer]).toEqual([null, null]); // dead at once
      await wait(10);
      expect(answer).toBe(false); // sign-out goes on
      expect(device.readRecord()).not.toBeNull();
      await wait(27); // the check is given up on, then the rest is done
      expect(await check).toBe("timeout");
      expect([device.readRecord(), getPrefs().phone.on]).toEqual([null, false]);
    });

    it("a document that cannot be deleted is given up on after six seconds", async () => {
      await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
      cloud.hang = { on: "transaction", until: never };
      let answer: boolean | null = null;
      void device.removeThisDevice().then((ok) => (answer = ok));
      await vi.waitFor(() => expect(cloud.transactions).toBe(2));
      await wait(7);
      expect([answer, device.readRecord()]).toEqual([true, null]);
    });
  });

  it("the same person coming back gets a new address too", async () => {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    cloud.offline = true;
    await device.removeThisDevice();
    cloud.offline = false;
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    expect(endpoints()).toEqual({ alice_0: "https://push.test/1", alice_1: "https://push.test/2" });
    expect(device.readRecord()?.id).toBe("alice_1");
    expect(getPrefs().phone.on).toBe(true);
  });
});

describe("keeping the lists current", () => {
  const id = () => "alice_0";
  const bills = (doc: Doc) => (doc.items as { kind: string }[]).filter((r) => r.kind === "bill").length;
  /** Alerts are on here, and on another device that wants bills only. */
  async function twoDevices() {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    const items = buildReminders(planner(), NOW, ["bill"]);
    cloud.docs.alice_1 = { ...cloud.docs[id()], endpoint: "https://push.test/other", kinds: ["bill"], items, nextAt: items[0].at };
    cloud.writes = [];
  }

  it("writes nothing when no list changed", async () => {
    await twoDevices();
    cloud.transactions = 0;
    await device.syncDevices("alice", { ...planner(), xp: 3 });
    expect([cloud.writes, cloud.transactions]).toEqual([[], 0]); // a transaction costs reads too
  });

  it("a bill paid on a laptop is gone from the phone, each with its own kinds", async () => {
    await twoDevices();
    expect(bills(cloud.docs.alice_1)).toBeGreaterThan(0);
    store.removeItem(device.DEVICE_KEY); // the laptop itself has no alerts
    const next = paid();
    next.bills[0] = { ...next.bills[0], paid: false, dueDay: 30 };
    await device.syncDevices("alice", next);
    expect(cloud.writes.sort()).toEqual([id(), "alice_1"].sort());
    expect(bills(cloud.docs.alice_1)).toBe((cloud.docs.alice_1.items as unknown[]).length);
    expect(cloud.docs[id()].kinds).toContain("task");
    expect(cloud.docs.alice_1.kinds).toEqual(["bill"]);
  });

  it("does not bring back what the sender took meanwhile", async () => {
    await twoDevices();
    const first = (cloud.docs[id()].items as { id: string; at: number }[])[0];
    vi.setSystemTime(first.at + 60_000);
    cloud.meanwhile = () => {
      const doc = cloud.docs[id()];
      doc.items = (doc.items as { id: string }[]).filter((r) => r.id !== first.id);
    };
    const s = planner();
    await device.syncDevices("alice", { ...s, tasks: s.tasks.slice(1) });
    expect((cloud.docs[id()].items as { id: string }[]).some((r) => r.id === first.id)).toBe(false);
  });

  it.each(["list", "transaction"] as const)("a check given up on (%s) never writes over a newer list", async (on) => {
    await twoDevices();
    let go = () => {};
    cloud.hang = { on, until: new Promise<void>((done) => (go = done)) };
    cloud.transactions = cloud.reads = 0;
    const old = device.syncDevices("alice", paid()).catch((e: Error) => e.message);
    await vi.waitFor(() => expect(on === "list" ? cloud.reads : cloud.transactions).toBe(1));
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await old).toBe("timeout");
    const newer = structuredClone(cloud.docs);
    go();
    cloud.hang = null;
    await vi.advanceTimersByTimeAsync(1000);
    expect([cloud.docs, cloud.writes]).toEqual([newer, []]);
  });

  it("writes another device's list for its own zone, and moves this one's when it travels", async () => {
    await twoDevices();
    cloud.docs.alice_1.zone = "Pacific/Auckland";
    cloud.docs.alice_0.zone = "Pacific/Auckland";
    await device.syncDevices("alice", planner());
    expect(cloud.docs.alice_0.zone).toBe(localZone());
    expect(cloud.docs.alice_1.zone).toBe("Pacific/Auckland");
    const hours = (cloud.docs.alice_1.items as { at: number }[]).map((r) =>
      new Date(r.at).toLocaleTimeString("en-GB", { timeZone: "Pacific/Auckland" }));
    expect(new Set(hours)).toEqual(new Set(["09:00:00"]));
    cloud.docs.alice_1.zone = "Nowhere/Land";
    cloud.writes = [];
    await device.syncDevices("alice", paid());
    expect(cloud.writes).toEqual(["alice_0"]); // the other one is left alone
  });

  it("a check that waited while alerts were turned on uses the new switches", async () => {
    const turningOn = device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    await Promise.all([turningOn, device.syncDevices("alice", planner())]);
    expect(cloud.docs[id()].kinds).toHaveLength(4);
    expect(cloud.writes).toHaveLength(1);
  });

  it("this device's switches go into its document; switched off means nothing is sent", async () => {
    await twoDevices();
    setKind("phone", "bill", false);
    setKind("phone", "water", true);
    await device.syncDevices("alice", planner());
    setKind("phone", "bill", true);
    setKind("phone", "water", false);
    expect(cloud.docs[id()].kinds).not.toContain("bill");
    expect(cloud.docs[id()].kinds).toContain("water");
    setChannel("phone", false);
    await device.syncDevices("alice", planner());
    expect(cloud.docs[id()]).toMatchObject({ kinds: [], items: [], nextAt: null });
    expect(cloud.docs.alice_1.kinds).toEqual(["bill"]);
  });

  it("follows a subscription the browser replaced, and one the sender removed", async () => {
    await twoDevices();
    sub = null;
    await device.syncDevices("alice", planner());
    expect(cloud.docs.alice_0.endpoint).toBe("https://push.test/2"); // the same place
    expect(Object.keys(cloud.docs)).toHaveLength(2);
    delete cloud.docs.alice_0;
    await device.syncDevices("alice", planner());
    expect(cloud.docs.alice_0.endpoint).toBe("https://push.test/3"); // the dead address is not used again
    expect(device.readRecord()).toEqual({ uid: "alice", id: "alice_0", endpoint: "https://push.test/3" });
  });
});

describe("five places", () => {
  const other = (n: number, updatedAt: number) => {
    cloud.docs[`alice_${n}`] = {
      uid: "alice", endpoint: `https://push.test/other${n}`, p256dh: "pk", auth: "au", kinds: [], zone: localZone(), items: [], nextAt: null, updatedAt,
    };
  };
  const turnOn = () => device.addThisDevice("alice", planner(), DEFAULT_PREFS);

  it("takes the first free one", async () => {
    [0, 1, 3].forEach((n) => other(n, 5));
    await turnOn();
    expect(device.readRecord()?.id).toBe("alice_2");
    expect(Object.keys(cloud.docs)).toHaveLength(4);
  });

  it("reuses the one that has this address", async () => {
    [0, 1, 2].forEach((n) => other(n, 5));
    cloud.docs.alice_1.endpoint = "https://push.test/here";
    sub = { endpoint: "https://push.test/here" };
    await turnOn();
    expect(device.readRecord()?.id).toBe("alice_1");
    expect(cloud.docs.alice_1).toMatchObject({ endpoint: "https://push.test/here", updatedAt: NOW });
    expect(Object.keys(cloud.docs)).toHaveLength(3);
  });

  it("replaces the oldest when all are taken", async () => {
    [9, 7, 3, 8, 6].forEach((at, n) => other(n, at));
    await turnOn();
    expect(device.readRecord()?.id).toBe("alice_2");
    expect(cloud.docs.alice_2.endpoint).toBe("https://push.test/1");
    expect(Object.keys(cloud.docs)).toHaveLength(5);
  });

  it("a replaced device says off, and leaves the new one alone", async () => {
    await turnOn();
    other(0, NOW);
    await device.syncDevices("alice", planner());
    expect([sub, device.readRecord(), getPrefs().phone.on]).toEqual([null, null, false]);
    expect(cloud.docs.alice_0.endpoint).toBe("https://push.test/other0");
    expect(cloud.docs.alice_0.kinds).toEqual([]);
  });

  it("turning off never deletes a place another device has taken", async () => {
    await turnOn();
    other(0, NOW);
    expect(await device.removeThisDevice()).toBe(true);
    expect(cloud.docs.alice_0.endpoint).toBe("https://push.test/other0");
    expect([sub, device.readRecord()]).toEqual([null, null]);
  });

  it("a removed device does not push out another one by itself", async () => {
    await turnOn();
    delete cloud.docs.alice_0;
    [0, 1, 2, 3, 4].forEach((n) => other(n, 1));
    cloud.docs.alice_0.endpoint = "https://push.test/newer";
    await device.syncDevices("alice", planner());
    expect(cloud.writes).toEqual(["alice_0"]); // only from turning on
    expect(getPrefs().phone.on).toBe(false);
  });
});

describe("when it checks", () => {
  const wait = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

  it("60 seconds after the last edit, once per burst, and only when ready", async () => {
    const run = vi.fn(async () => true);
    const timer = device.createTimer(run);
    timer.setReady(true);
    timer.edited();
    await wait(50);
    timer.edited();
    timer.setReady(false); // saving
    await wait(59);
    expect(run).toHaveBeenCalledTimes(0);
    timer.setReady(true);
    await wait(0.9);
    expect(run).toHaveBeenCalledTimes(0);
    await wait(0.2);
    expect(run).toHaveBeenCalledTimes(1);
    await wait(3600);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("soon after opening, as soon as it can", async () => {
    const run = vi.fn(async () => true);
    const timer = device.createTimer(run);
    timer.setReady(true);
    timer.opened(); // what is on screen may be old: not ready any more
    await wait(30);
    expect(run).toHaveBeenCalledTimes(0);
    timer.setReady(true);
    await wait(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("at once when the app is left with an edit waiting, and only then", async () => {
    const run = vi.fn(async () => true);
    const timer = device.createTimer(run);
    timer.setReady(true);
    timer.hidden();
    expect(run).toHaveBeenCalledTimes(0);
    timer.edited();
    await wait(2);
    timer.hidden(); // visibilitychange
    expect(run).toHaveBeenCalledTimes(1);
    timer.hidden(); // pagehide
    timer.hidden();
    await wait(3600);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("left while the planner is still being saved: as soon as it is saved", async () => {
    const run = vi.fn(async () => true);
    const timer = device.createTimer(run);
    timer.edited();
    timer.hidden();
    await wait(5);
    expect(run).toHaveBeenCalledTimes(0);
    timer.setReady(true);
    await wait(0);
    expect(run).toHaveBeenCalledTimes(1);
    await wait(3600);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("leaving, coming back and leaving again writes once; a failed one is sent on return", async () => {
    await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
    cloud.writes = [];
    const timer = device.createTimer(() => device.syncDevices("alice", paid()).then(() => true, () => false));
    timer.setReady(true);
    timer.edited();
    cloud.offline = true; // the page was frozen before it got through
    timer.hidden();
    await wait(1);
    expect(cloud.writes).toEqual([]);
    cloud.offline = false;
    timer.opened();
    timer.setReady(true);
    await wait(9);
    expect(cloud.writes).toEqual(["alice_0"]);
    for (let i = 0; i < 5; i++) {
      timer.hidden();
      timer.opened();
      timer.setReady(true);
      await wait(9);
    }
    expect(cloud.writes).toEqual(["alice_0"]);
  });

  it("an opening is forgotten when the app is left; an edit still waiting is not", async () => {
    const run = vi.fn(async () => true);
    const timer = device.createTimer(run);
    timer.opened();
    timer.setReady(true);
    await wait(0.2);
    timer.hidden();
    await wait(3600);
    expect(run).toHaveBeenCalledTimes(0);
    timer.opened();
    timer.edited();
    timer.hidden(); // not synced yet, and then away for long
    await wait(3600);
    timer.setReady(true);
    await wait(60);
    expect(run).toHaveBeenCalledTimes(0);
    timer.opened();
    timer.setReady(true);
    timer.hidden(); // a short look is enough for an edit
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("gives up after three failures until something happens", async () => {
    const run = vi.fn(async () => false);
    const timer = device.createTimer(run);
    timer.opened();
    timer.setReady(true);
    await wait(3600);
    expect(run).toHaveBeenCalledTimes(3);
    timer.edited();
    await wait(60);
    expect(run).toHaveBeenCalledTimes(4);
    timer.stop();
    await wait(3600);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("the same plan gives the same text, a changed one another", () => {
    const text = device.planText(planner(), ON, NOW);
    expect(device.planText({ ...planner(), xp: 9 }, ON, NOW + 3_600_000)).toBe(text);
    expect(device.planText(paid(), ON, NOW)).not.toBe(text);
    expect(device.planText(planner(), DEFAULT_PREFS, NOW)).not.toBe(text);
  });
});
