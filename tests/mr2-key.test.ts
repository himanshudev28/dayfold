/* A device whose subscription was made with an earlier alert key, against a stand-in browser and Firestore. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { standInFirestore } from "./helpers/firestore";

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
standInFirestore(() => {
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

import { phoneStatus } from "../src/lib/push/client";
import * as device from "../src/lib/push/device";
import { DEFAULT_PREFS, getPrefs, setChannel } from "../src/lib/notify";
import { createInitialState } from "../src/lib/seed";
import { memory } from "./helpers/cloud";

const NOW = new Date(2026, 11, 28, 7, 0).getTime();
const planner = () => createInitialState("2026-12-28");
const paid = () => {
  const s = planner();
  return { ...s, bills: s.bills.map((b) => ({ ...b, paid: true, paidMonth: "2026-12" })) };
};

let store: ReturnType<typeof memory>;
let sub: null | { endpoint: string; key?: number[] };
let made = 0;
let stuck = false;
let refuse = false;
let slow = 0;
let asked = 0;
const wrap = (s: { endpoint: string; key?: number[] }) => ({
  endpoint: s.endpoint,
  ...(s.key ? { options: { userVisibleOnly: true, applicationServerKey: new Uint8Array(s.key).buffer } } : {}),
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
    const key = [...options.applicationServerKey];
    if (sub?.key && String(sub.key) !== String(key)) throw Object.assign(new Error("a subscription with a different applicationServerKey already exists"), { name: "InvalidStateError" });
    sub ??= { endpoint: `https://push.test/${++made}`, key };
    return wrap(sub);
  },
};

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

const OLD_KEY = [4, 9, 9, 9, 9];
/** Alerts were turned on here before the owner changed the keys. */
async function oldKeyDevice() {
  await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
  sub = { ...sub!, key: OLD_KEY };
  asked = 0;
  cloud.writes = [];
}
const seen = () => {
  const record = device.readRecord();
  return {
    asked,
    endpoint: record?.endpoint,
    key: sub?.key,
    slots: Object.entries(cloud.docs).map(([id, d]) => `${id} ${d.endpoint}`),
    status: phoneStatus({
      configured: true, device: "ios", supported: true, installed: true, signedIn: true, permission: "granted",
      subscribed: getPrefs().phone.on && record !== null && record.uid === "alice",
    }),
  };
};
it("opening the app after a key change subscribes again, once", async () => {
  await oldKeyDevice();
  for (let i = 0; i < 10; i++) await device.syncDevices("alice", i % 2 ? planner() : paid());
  expect(seen()).toMatchObject({ endpoint: "https://push.test/2", key: [4, 0, 1, 251, 255], slots: ["alice_0 https://push.test/2"], status: "on" });
  expect(asked).toBe(2); // one refused for the old key, one made
});
it("turning off and on again does repair it, as the docs say", async () => {
  await oldKeyDevice();
  await device.removeThisDevice();
  await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
  expect(seen()).toMatchObject({ endpoint: "https://push.test/2", key: [4, 0, 1, 251, 255], status: "on" });
});
it("same key: no new subscription on each opening", async () => {
  await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
  asked = 0;
  for (let i = 0; i < 5; i++) await device.syncDevices("alice", planner());
  expect(asked).toBe(0);
});
it("a browser without options: no new subscription", async () => {
  await device.addThisDevice("alice", planner(), DEFAULT_PREFS);
  sub = { endpoint: sub!.endpoint };
  asked = 0;
  await device.syncDevices("alice", planner());
  expect(asked).toBe(0);
});
