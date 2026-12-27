/*
 * Who owns the planner on screen: the real account hook, with a few lines of
 * React and a stand-in for Google and Firestore.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => {
  let slots: unknown[] = [];
  let i = 0;
  let effects: (() => void)[] = [];
  return {
    useState(init: unknown) {
      const k = i++;
      if (!(k in slots)) slots[k] = typeof init === "function" ? (init as () => unknown)() : init;
      return [slots[k], (v: unknown) => {
        slots[k] = typeof v === "function" ? (v as (old: unknown) => unknown)(slots[k]) : v;
      }];
    },
    useRef(v: unknown) {
      const k = i++;
      return (slots[k] ??= { current: v });
    },
    useCallback: (f: unknown) => f,
    useEffect(f: () => void | (() => void), deps: unknown[]) {
      const k = i++;
      const old = slots[k] as { deps: unknown[]; clean?: () => void } | undefined;
      if (!old || deps.some((d, j) => d !== old.deps[j])) {
        effects.push(() => {
          old?.clean?.();
          slots[k] = { deps, clean: f() ?? undefined };
        });
      }
    },
    render<T>(hook: () => T) {
      i = 0;
      effects = [];
      const out = hook();
      effects.forEach((e) => e());
      return out;
    },
    reset() {
      slots = [];
    },
  };
});
vi.mock("react", () => react);

const cloud = vi.hoisted(() => ({
  user: null as null | { uid: string; name: string; email: string; photo: null },
  next: null as null | { uid: string; name: string; email: string; photo: null },
  tell: null as null | ((user: unknown) => void),
  remoteFor: null as unknown as (uid: string) => unknown,
}));
vi.mock("../src/lib/cloud/auth", async (original) => ({
  firstName: (await original<typeof import("../src/lib/cloud/auth")>()).firstName,
  NAME_KEY: "dayfold_name",
  rememberedName: () => window.localStorage.getItem("dayfold_name") ?? "",
  saveUserName: async (name: string) => (cloud.user = { ...cloud.user!, name }),
  wasSignedIn: () => window.localStorage.getItem("dayfold_signed_in") === "1",
  watchUser: async (tell: (user: unknown) => void) => {
    cloud.tell = tell;
    queueMicrotask(() => tell(cloud.user));
    return () => {};
  },
  signInWithGoogle: async () => {
    cloud.user = cloud.next;
    window.localStorage.setItem("dayfold_signed_in", "1");
    cloud.tell?.(cloud.user);
    return cloud.user;
  },
  signOutUser: async () => {
    cloud.user = null;
    window.localStorage.removeItem("dayfold_signed_in");
    cloud.tell?.(null);
  },
}));
vi.mock("../src/lib/cloud/client", () => ({ getCloud: async () => ({ db: null }) }));
vi.mock("../src/lib/cloud/remote", () => ({ createRemote: async (_db: unknown, uid: string) => cloud.remoteFor(uid) }));

import { diffDocs } from "../src/lib/cloud/merge";
import { toDocs } from "../src/lib/cloud/shape";
import * as sync from "../src/lib/cloud/sync";
import { createUsage, DAILY_LIMIT } from "../src/lib/cloud/usage";
import { cachedUserPlanner, useCloudSync } from "../src/lib/cloud/useCloudSync";
import { toKey } from "../src/lib/dates";
import { loadState, saveState, STORAGE_KEY } from "../src/lib/persist";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { createServer, memory, persistUser, task, type Server } from "./helpers/cloud";

const ALICE = { uid: "alice", name: "Alice", email: "a@x", photo: null };
const BOB = { uid: "bob", name: "Bob", email: "b@x", photo: null };
const SECRET = "ALICE PRIVATE";

let store: ReturnType<typeof memory>;
let servers: Record<string, Server>;
let notices: string[];
let stateRef: { current: PlannerState };
let keyRef: { current: string };
let canSave: { current: boolean };
let api: ReturnType<typeof useCloudSync>;

const serverOf = (uid: string) => (servers[uid] ??= createServer());

/** A server that answers at once. */
function remoteFor(uid: string) {
  const server = serverOf(uid);
  return {
    listen(_since: unknown, on: (batch: unknown) => void) {
      let live = true;
      queueMicrotask(() => {
        if (!live) return;
        const names = Object.keys(server.docs);
        on({
          docs: structuredClone(server.docs),
          seen: Object.fromEntries(names.map((n) => [n, { ...server.seen[n] }])),
          newest: { days: server.newest("days"), data: server.newest("data") },
          synced: true,
        });
      });
      return () => { live = false; };
    },
    async write(changes: Parameters<Server["apply"]>[0]) {
      server.apply(changes);
    },
    async transact(names: string[], build: (s: unknown) => (Parameters<Server["apply"]>[0][number] & { seen: Record<string, number> })[]) {
      const writes = build(Object.fromEntries(names.map((n) => [n, server.read(n)])));
      server.apply(writes.filter((w) => w.changes.length), Object.fromEntries(writes.map((w) => [w.doc, w.seen])));
    },
    async fetchAll() {
      return { docs: structuredClone(server.docs), newest: { days: server.newest("days"), data: server.newest("data") } };
    },
  };
}

const writer = {
  flush() {
    if (keyRef.current === STORAGE_KEY) {
      if (canSave.current) saveState(store, stateRef.current, keyRef.current);
    } else persistUser(store, stateRef.current, keyRef.current.slice(STORAGE_KEY.length + 1));
  },
  cancel() {},
};
const useAccount = () =>
  useCloudSync({
    hydrated: true,
    state: stateRef.current,
    stateRef,
    setState: (next) => { stateRef.current = next; },
    keyRef,
    canSave,
    writer,
    onSwap() {},
    notify: (title, subtitle) => void notices.push(`${title}. ${subtitle}`),
  });

async function settleAll() {
  for (let i = 0; i < 12; i++) {
    await vi.advanceTimersByTimeAsync(700);
    api = react.render(useAccount);
  }
}
/** What store.tsx does when the page loads. */
async function load() {
  react.reset();
  keyRef = { current: STORAGE_KEY };
  canSave = { current: true };
  const today = toKey(new Date());
  const cached = cachedUserPlanner(store as never, today);
  if (cached) keyRef.current = cached.key;
  stateRef = { current: cached ? cached.state : loadState(store, today).state };
  api = react.render(useAccount);
  await settleAll();
}
async function edit(change: (s: PlannerState) => PlannerState) {
  stateRef.current = change(stateRef.current);
  writer.flush();
  api = react.render(useAccount);
  await settleAll();
}
async function signIn(user: typeof ALICE) {
  cloud.next = user;
  await api.signIn();
  await settleAll();
}
async function choose(choice: "bring" | "fresh") {
  api.chooseFirstSignIn(choice);
  await settleAll();
}
async function expireLogin() {
  cloud.user = null;
  store.removeItem("dayfold_signed_in");
  cloud.tell!(null);
  await settleAll();
}
const addSecret = (s: PlannerState) => ({ ...s, tasks: [...s.tasks, task("secret", { title: SECRET })] });
const has = (value: unknown) => JSON.stringify(value).includes(SECRET);
const keys = () => [...store.data.keys()];

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 2, 10, 9));
  store = memory();
  servers = {};
  notices = [];
  cloud.user = null;
  cloud.remoteFor = remoteFor;
  const nothing = { addEventListener() {}, removeEventListener() {} };
  vi.stubGlobal("window", { localStorage: store, ...nothing });
  vi.stubGlobal("document", { visibilityState: "visible", ...nothing });
  vi.stubGlobal("navigator", { onLine: true });
  await load();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Must 1: a planner stays with its owner", () => {
  async function aliceExpires() {
    await signIn(ALICE);
    await choose("fresh");
    await edit(addSecret);
    await expireLogin();
  }

  it("never uploads one person's planner into another's account", async () => {
    await aliceExpires();
    expect(has(stateRef.current)).toBe(false);
    await signIn(BOB);
    await load(); // reload before answering
    await choose("bring");
    expect(has(serverOf("bob").docs)).toBe(false);
    expect(has(stateRef.current)).toBe(false);
  });

  it("leaves the screen of someone else's copy when a different person turns up", async () => {
    await signIn(ALICE);
    await choose("fresh");
    await edit(addSecret);
    cloud.user = BOB; // the browser's Google session changed while the app was closed
    await load();
    expect(has(stateRef.current)).toBe(false);
    await choose("bring");
    expect(has(serverOf("bob").docs)).toBe(false);
  });

  it("says why the screen changed, keeps the unsent copy, and forgets who was here", async () => {
    await aliceExpires();
    expect(notices.join()).toMatch(/signed out/i);
    expect(store.getItem("dayfold_last_uid")).toBeNull();
    expect(keys()).toContain(sync.userKey("alice"));
    await signIn(ALICE);
    expect(has(stateRef.current)).toBe(true);
  });
});

describe("Should 3: the cloud filled while the first question was open", () => {
  for (const choice of ["fresh", "bring"] as const) {
    it(`opens the cloud copy instead of ${choice}`, async () => {
      await signIn(ALICE);
      expect(api.firstSignIn).not.toBeNull();
      const other = { ...createEmptyState(stateRef.current.currentDate), dailyBudget: 9999, xp: 70, level: 12 };
      const server = serverOf("alice");
      server.apply(diffDocs({}, toDocs(other)));
      await choose(choice);
      expect([stateRef.current.dailyBudget, stateRef.current.xp, stateRef.current.level]).toEqual([9999, 70, 12]);
      expect(server.docs["data/money"].budget).toBe(9999);
      expect(server.docs["data/settings"]).toMatchObject({ xp: 70, level: 12 });
      expect(notices.join()).toMatch(/already has a planner/i);
    });
  }
});

describe("signing out", () => {
  it("removes every copy this user's data is in", async () => {
    await signIn(ALICE);
    await choose("fresh");
    await edit(addSecret);
    // a damaged copy of hers gets put aside
    const key = sync.userKey("alice");
    loadState({ getItem: (k) => (k === key ? `{"${SECRET}` : store.getItem(k)), setItem: store.setItem }, "2027-03-10", key);
    expect((await api.signOut()).ok).toBe(true);
    await settleAll();
    expect([...store.data.entries()].filter(([, v]) => v.includes(SECRET)).map(([k]) => k)).toEqual([]);
    expect(has(stateRef.current)).toBe(false);
  });

  it("another tab cannot save the copy back afterwards", async () => {
    await signIn(ALICE);
    await choose("fresh");
    await edit(addSecret);
    const theirs = stateRef.current;
    await api.signOut();
    persistUser(store, theirs, "alice");
    expect(keys().filter((k) => k.includes("alice"))).toEqual([]);
  });
});

describe("import", () => {
  it("knows whose planner is on screen from where it is stored", async () => {
    const ownerOf = (sync as { ownerOf?: (key: string) => string | null }).ownerOf;
    expect(ownerOf?.(STORAGE_KEY)).toBeNull();
    expect(ownerOf?.(sync.userKey("alice"))).toBe("alice");
  });
});

describe("the name in the greeting", () => {
  it("is empty for a guest and the first name once signed in", async () => {
    await load();
    expect(api.greetName).toBe("");
    cloud.next = { ...ALICE, name: "  Alice van Dam " };
    await api.signIn();
    await settleAll();
    expect(api.greetName).toBe("Alice");
  });

  it("stays empty when the account has none, until they give one", async () => {
    await load();
    cloud.next = { ...ALICE, name: "" };
    await api.signIn();
    await settleAll();
    expect(api.greetName).toBe("");
    await api.saveName("Ali");
    await settleAll();
    expect(api.greetName).toBe("Ali");
    await api.signOut(true);
    await settleAll();
    expect(api.greetName).toBe("");
  });
});

describe("an account this version cannot read", () => {
  let reads = 0;
  let wakes: (() => void)[] = [];
  const wake = async () => {
    wakes.forEach((f) => f());
    await settleAll();
  };
  const broken = () => {
    const today = stateRef.current.currentDate;
    const habit = { id: "h", name: "x", icon: "from-a-later-version", days: Array(7).fill(false), streak: 0, doneToday: false };
    return toDocs({ ...createEmptyState(today), dailyBudget: 9999, habits: [habit] as never });
  };

  beforeEach(async () => {
    reads = 0;
    wakes = [];
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: (_: string, f: () => void) => void wakes.push(f),
      removeEventListener: (_: string, f: () => void) => { wakes = wakes.filter((x) => x !== f); },
    });
    cloud.remoteFor = (uid) => {
      const remote = remoteFor(uid);
      return { ...remote, fetchAll: async () => { reads += 1; return remote.fetchAll(); } };
    };
    await load();
    serverOf("alice").apply(diffDocs({}, broken()));
    cloud.tell = null; // left over from the test before
    await signIn(ALICE);
  });

  it("is read again less and less often, and not at each return to the page", async () => {
    expect(reads).toBe(1);
    for (let i = 0; i < 5; i++) await wake();
    expect(reads).toBe(1);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(reads).toBeGreaterThan(3);
    expect(reads).toBeLessThanOrEqual(8);
    // Readable again: it opens by itself
    serverOf("alice").docs["data/habits"] = {};
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    await settleAll();
    expect(stateRef.current.dailyBudget).toBe(9999);
  });

  it("is left alone above the daily limit, unless the user signs in again", async () => {
    createUsage(store, "dayfold_cloud_usage", () => toKey(new Date())).add(DAILY_LIMIT, 1);
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
    await wake();
    expect(reads).toBe(1);
    await signIn(ALICE);
    expect(reads).toBe(2);
  });

  it("is tried at once when only the connection was missing", async () => {
    await api.signOut(true);
    await settleAll();
    serverOf("bob").apply(diffDocs({}, { ...broken(), "data/habits": {} }));
    let offline = true;
    const online = cloud.remoteFor;
    cloud.remoteFor = (uid) => {
      if (offline) throw { code: "unavailable" };
      return online(uid);
    };
    await signIn(BOB);
    expect(stateRef.current.dailyBudget).not.toBe(9999);
    offline = false;
    await wake();
    expect(stateRef.current.dailyBudget).toBe(9999);
  });
});
