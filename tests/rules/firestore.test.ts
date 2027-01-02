/* Rules, and the real Firestore reads and writes, against the emulator only. */
import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp } from "firebase/app";
import {
  collection, connectFirestoreEmulator, deleteField, doc, getDoc, getDocs, initializeFirestore, serverTimestamp,
  setDoc, Timestamp, deleteDoc, terminate, updateDoc,
} from "firebase/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { diffDocs, type Docs } from "../../src/lib/cloud/merge";
import { createRemote } from "../../src/lib/cloud/remote";
import { fromDocs, toDocs } from "../../src/lib/cloud/shape";
import { createSync, PUSH_DELAY, readUserCopy, saveUserCopy, saveUserState, type SyncReport } from "../../src/lib/cloud/sync";
import { createUsage } from "../../src/lib/cloud/usage";
import { addFocusMinutes, addPages, readExtras, writeList } from "../../src/lib/extras";
import { readPrefs, writePrefs } from "../../src/lib/prefs";
import { createEmptyState, createInitialState } from "../../src/lib/seed";
import { addSticky, removeSticky } from "../../src/lib/sticky";
import type { PlannerState } from "../../src/lib/types";
import { memory } from "../helpers/cloud";

const PROJECT = "demo-dayfold";
const TODAY = "2026-12-26";
// Set by `emulators:exec`
const PORT = Number(process.env.FIRESTORE_EMULATOR_HOST?.split(":")[1] ?? 8080);
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: PORT },
  });
  await env.clearFirestore();
});
afterAll(() => env.cleanup());

const good = () => ({ v: 1, updatedAt: serverTimestamp() });
const as = (uid: string) => env.authenticatedContext(uid).firestore() as never;

describe("rules", () => {
  it("lets the owner write and read the listed documents", async () => {
    for (const path of ["days/2026-12-26", "data/settings", "data/tasks", "data/journal-2026", "data/home"]) {
      await assertSucceeds(setDoc(doc(as("ann"), `users/ann/${path}`), good()));
      await assertSucceeds(getDoc(doc(as("ann"), `users/ann/${path}`)));
    }
    await assertSucceeds(getDocs(collection(as("ann"), "users/ann/days")));
  });

  it("refuses another user and a signed-out visitor", async () => {
    for (const db of [as("bob"), env.unauthenticatedContext().firestore() as never]) {
      await assertFails(getDoc(doc(db, "users/ann/data/settings")));
      await assertFails(getDocs(collection(db, "users/ann/days")));
      await assertFails(setDoc(doc(db, "users/ann/data/settings"), good()));
    }
  });

  it("refuses other names, stamps and versions", async () => {
    const db = as("ann");
    for (const path of ["data/secrets", "data/journal-26", "days/today", "other/x", "data/settings/x/y"]) {
      await assertFails(setDoc(doc(db, `users/ann/${path}`), good()));
    }
    const settings = doc(db, "users/ann/data/settings");
    await assertFails(setDoc(settings, { ...good(), updatedAt: Timestamp.fromMillis(1) }));
    await assertFails(setDoc(settings, { v: 1, xp: 1 }));
    await assertFails(setDoc(settings, { ...good(), v: 2 }));
  });

  const stamped = (fields: Record<string, unknown>) => ({ v: 1, updatedAt: serverTimestamp(), ...fields });
  const put = (path: string, fields: Record<string, unknown>) =>
    setDoc(doc(as("ann"), `users/ann/${path}`), stamped(fields));

  it("refuses fields a document does not have", async () => {
    for (const path of ["days/2027-01-01", "data/tasks", "data/settings", "data/home", "data/journal-2027"]) {
      await assertFails(put(path, { anything: "x".repeat(1000) }));
    }
    await assertFails(put("data/tasks", { bills: {} }));
    await assertFails(put("days/2027-01-01", { entries: {} }));
  });

  it("refuses dates that are not dates, and years outside 2020 to 2099", async () => {
    for (const day of ["9999-99-99", "2027-13-01", "2027-00-10", "2027-01-32", "2019-12-31", "2100-01-01", "2027-1-1"]) {
      await assertFails(put(`days/${day}`, {}));
    }
    for (const name of ["journal-0001", "journal-2019", "journal-2100", "journal-9999"]) {
      await assertFails(put(`data/${name}`, {}));
    }
    for (const day of ["2020-01-01", "2028-02-29", "2099-12-31"]) await assertSucceeds(put(`days/${day}`, {}));
    await assertSucceeds(put("data/journal-2099", {}));
  });

  it("refuses wrong types", async () => {
    const wrong: [string, Record<string, unknown>][] = [
      ["data/settings", { xp: "lots" }],
      ["data/tasks", { tasks: "x" }],
      ["data/habits", { habits: [1] }],
      ["data/calendar", { events: 4 }],
      ["data/plans", { goals: "x" }],
      ["data/health", { waterGoal: "8" }],
      ["data/money", { budget: {} }],
      ["data/money", { monthBudget: 5 }],
      ["data/budget", { month: "lots" }],
      ["data/budget", {}],
      ["data/home", { family: [] }],
      ["data/library", { spanishXp: "1" }],
      ["data/journal-2027", { entries: "x" }],
      ["days/2027-01-02", { notes: "x" }],
      ["days/2027-01-02", { steps: "many" }],
      ["days/2027-01-02", { gratitude: "x" }],
      ["days/2027-01-02", { gratitude: new Array(50).fill("x") }],
      ["days/2027-01-02", { waterLastTime: "x".repeat(100) }],
      ["data/money", { seen: "x" }],
      ["data/money", { seen: Object.fromEntries(new Array(21).fill(0).map((_, i) => [`d${i}`, i])) }],
    ];
    for (const [path, fields] of wrong) await assertFails(put(path, fields));
  });

  it("refuses deleting, listing users and writing the user record", async () => {
    const db = as("ann");
    await assertFails(deleteDoc(doc(db, "users/ann/data/settings")));
    await assertFails(getDocs(collection(db, "users")));
    await assertFails(setDoc(doc(db, "users/ann"), good()));
    await assertFails(setDoc(doc(db, "elsewhere/x"), good()));
  });
});

describe("rules for data/sticky", () => {
  const path = (uid: string) => doc(as(uid), `users/${uid}/data/sticky`);
  const things = (n: number, from = 0) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`i${i + from}`, { id: `i${i + from}`, text: "x", kind: "note", done: false }]));
  const list = (items: Record<string, unknown>) => ({ items, order: Object.keys(items) });
  const marks = (...ids: string[]) => list(Object.fromEntries(ids.map((id) => [id, true])));
  const put = (uid: string, fields: Record<string, unknown>) => setDoc(path(uid), { ...good(), ...fields });

  it("lets the owner, and nobody else, read and write it", async () => {
    await assertSucceeds(put("sam", { sticky: list(things(2)), removed: marks("gone") }));
    await assertSucceeds(getDoc(path("sam")));
    for (const db of [as("bob"), env.unauthenticatedContext().firestore() as never]) {
      await assertFails(getDoc(doc(db, "users/sam/data/sticky")));
      await assertFails(setDoc(doc(db, "users/sam/data/sticky"), good()));
    }
    await assertFails(deleteDoc(path("sam")));
  });

  it("refuses other fields, wrong types and lists that are too long", async () => {
    const order = (n: number) => Array.from({ length: n }, (_, i) => `i${i}`);
    for (const fields of [
      { anything: "x" }, { notes: list({}) }, { sticky: "x" }, { sticky: [1] }, { removed: ["a"] }, { sticky: { a: 1 } },
      { sticky: { items: [], order: [] } }, { sticky: { items: {}, order: {} } }, { sticky: { ...list({}), more: 1 } },
      { sticky: list(things(151)) }, { sticky: { items: {}, order: order(151) } }, { removed: marks(...order(401)) },
      { v: 2 }, { updatedAt: Timestamp.fromMillis(1) },
    ]) await assertFails(put("tom", fields));
    await assertSucceeds(put("tom", { sticky: list(things(150)), removed: marks(...order(400).map((x) => `old-${x}`)) }));
  });

  it("lets an item go only when that is remembered, so an older app cannot empty the list", async () => {
    await assertSucceeds(put("uma", { sticky: list(things(2)), removed: marks() }));
    const older = { ...good(), sticky: { items: { i0: deleteField(), i1: deleteField() }, order: [] }, removed: marks() };
    await assertFails(setDoc(path("uma"), older, { merge: true }));
    // Nor one of the two, even if something else is remembered
    await assertFails(put("uma", { sticky: list(things(1, 1)), removed: marks("other") }));
    await assertFails(put("uma", { sticky: list(things(1, 1)) }));
    await assertSucceeds(put("uma", { sticky: list(things(1, 1)), removed: marks("i0") }));
    // Undo brings it back as a new item, and an older removal may be forgotten
    await assertSucceeds(put("uma", { sticky: list({ ...things(1, 1), ...things(1, 7) }), removed: marks("i0") }));
    await assertSucceeds(put("uma", { sticky: list(things(1, 1)), removed: marks("i7") }));
    // The last item goes: only `removed` is left, and that cannot be wiped either
    await assertSucceeds(put("uma", { sticky: list({}), removed: marks("i7", "i1") }));
    await assertFails(updateDoc(path("uma"), { ...good(), removed: marks() }));
    await assertSucceeds(put("uma", { sticky: list(things(2, 10)), removed: marks("i7", "i1") }));
  });
});

describe.each(["prefs", "extras"])("rules for data/%s", (name) => {
  const ref = (uid: string, db = as(uid)) => doc(db, `users/${uid}/data/${name}`);
  const put = (uid: string, fields: Record<string, unknown>) => setDoc(ref(uid), { ...good(), ...fields });
  const keys = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, i]));

  it("lets the owner, and nobody else, read and write it", async () => {
    await assertSucceeds(put(`${name}-sam`, { kept: 1, set: { look: "dark" }, lists: {} }));
    await assertSucceeds(getDoc(ref(`${name}-sam`)));
    for (const db of [as("bob"), env.unauthenticatedContext().firestore() as never]) {
      await assertFails(getDoc(ref(`${name}-sam`, db)));
      await assertFails(setDoc(ref(`${name}-sam`, db), { ...good(), kept: 1 }));
    }
    await assertFails(deleteDoc(ref(`${name}-sam`)));
  });

  it("refuses a write without `kept`, other fields, wrong types and too many keys", async () => {
    for (const fields of [
      {}, { set: {}, lists: {} }, { kept: "1" }, { kept: true }, { kept: null }, { kept: 1, more: 1 },
      { kept: 1, set: "x" }, { kept: 1, set: [1] }, { kept: 1, lists: 4 }, { kept: 1, set: keys(41) },
      { kept: 1, lists: keys(21) }, { kept: 1, v: 2 }, { kept: 1, updatedAt: Timestamp.fromMillis(1) },
      { kept: 1, seen: keys(21) },
    ]) await assertFails(put(`${name}-tom`, fields));
    await assertSucceeds(put(`${name}-tom`, { kept: 1, set: keys(40), lists: keys(20) }));
    await assertSucceeds(put(`${name}-tom`, { kept: 1 }));
  });

  it("takes keys it does not know inside `set` and `lists`, and refuses a write that removes `kept`", async () => {
    const uid = `${name}-uma`;
    await assertSucceeds(put(uid, { kept: 1, set: { later: { deep: [1] } }, lists: { later: "x" } }));
    const older = { ...good(), kept: deleteField(), set: { later: deleteField() }, lists: { later: deleteField() } };
    await assertFails(setDoc(ref(uid), older, { merge: true }));
    await assertFails(updateDoc(ref(uid), { ...good(), kept: deleteField() }));
    await assertFails(put(uid, { set: {}, lists: {} }));
    // Emptying what it holds is a normal edit for a window that knows the document
    await assertSucceeds(updateDoc(ref(uid), { ...good(), "set.later": deleteField() }));
  });
});

describe("the planner in Firestore", () => {
  const apps: ReturnType<typeof initializeApp>[] = [];
  async function device(uid: string, name: string, project = PROJECT) {
    const app = initializeApp({ projectId: project, apiKey: "demo-key" }, name);
    apps.push(app);
    const db = initializeFirestore(app, {});
    connectFirestoreEmulator(db, "127.0.0.1", PORT, { mockUserToken: { sub: uid } });
    return createRemote(db, uid);
  }
  afterAll(async () => {
    for (const app of apps) {
      const { getFirestore } = await import("firebase/firestore");
      await terminate(getFirestore(app));
      await deleteApp(app);
    }
  });

  type Remote = Awaited<ReturnType<typeof createRemote>>;
  /** Sends changes the way the engine does: inside a transaction. */
  const write = (remote: Remote, changes: ReturnType<typeof diffDocs>) =>
    remote.transact(
      changes.map((c) => c.doc),
      () => changes.map((c) => ({ ...c, seen: { phone: 1 } })),
    );

  it("stores a whole planner and gives it back unchanged", async () => {
    const remote = await device("cal", "one");
    const state = createInitialState(TODAY);
    const docs = toDocs(state);
    await write(remote, diffDocs({}, docs));
    const back = await (await device("cal", "two")).fetchAll();
    expect(diffDocs(docs, back.docs)).toEqual([]);
    expect(diffDocs(docs, toDocs(fromDocs(back.docs, createEmptyState(TODAY))))).toEqual([]);
    expect(back.newest.data).toBeGreaterThan(0);
    expect(back.newest.days).toBeGreaterThan(0);
  });

  it("accepts a planner with every field filled and a month of days in one transaction", async () => {
    const remote = await device("eve", "five");
    const seed = createInitialState(TODAY);
    const ticks = [{ id: "c1", text: "x", done: true }];
    const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;
    const full = {
      ...seed,
      sleepSetOn: TODAY,
      gratitudeRun: { n: 3, on: TODAY },
      gratitude: ["a", "b", "c"],
      todayMood: 3,
      waterLastTime: "09:00",
      tasks: seed.tasks.map((t, i) => ({ ...t, done: i % 2 === 0, subtasks: ticks, note: "n", date: TODAY })),
      laterTasks: [{ ...seed.tasks[0], id: "later", date: "2027-01-05" }],
      exercises: seed.exercises.map((e) => ({ ...e, sets: e.sets.map(() => true) })),
      goalExtras: { g1: { target: TODAY, notes: "n", order: ["m1"], habitIds: ["h1"] } },
      weekPlan: { [TODAY]: [{ id: "w1", t: "x", c: "#000" }] },
      packed: { p1: true },
      plannedMeals: ["a"],
      unscheduled: ["x"],
      weeklyReviews: { "2026-12-21": { highlight: "h", nextFocus: "f" } },
      days: {
        ...seed.days,
        ...Object.fromEntries(
          new Array(30).fill(0).map((_, i) => [
            day(i + 1),
            { ...seed.days[Object.keys(seed.days)[0]], date: day(i + 1), tasks: [{ ...seed.tasks[0], id: `t${i}`, done: true }] },
          ]),
        ),
      },
    };
    const docs = toDocs(full);
    await write(remote, diffDocs({}, docs));
    expect(diffDocs(docs, (await remote.fetchAll()).docs)).toEqual([]);
    // and again, over what is there
    const after = toDocs({ ...full, dailyBudget: 5, steps: 9 });
    await write(remote, diffDocs(docs, after));
    expect(diffDocs(after, (await remote.fetchAll()).docs)).toEqual([]);
  });

  it("accepts a library that remembers a removed book", async () => {
    const remote = await device("fay", "six");
    const seed = createInitialState(TODAY);
    const gone = seed.books[0].id;
    const state = {
      ...seed,
      books: seed.books.slice(1),
      bookQueueIds: seed.bookQueueIds.filter((id) => id !== gone),
      removedBookIds: [gone],
    };
    await write(remote, diffDocs({}, toDocs(state)));
    const back = fromDocs((await remote.fetchAll()).docs, createEmptyState(TODAY));
    expect(back.removedBookIds).toEqual([gone]);
  });

  it("stores the month's budget, and an older app that hears of it cannot take it away", async () => {
    const phone = await device("ivy", "eleven");
    const state = { ...createEmptyState(TODAY), monthBudget: 45000 };
    await write(phone, diffDocs({}, toDocs(state)));
    const { docs } = await phone.fetchAll();
    expect(fromDocs(docs, createEmptyState(TODAY)).monthBudget).toBe(45000);
    const { ["data/budget"]: unknown, ...known } = docs;
    expect(unknown).toEqual({ month: 45000 });
    await expect(write(await device("ivy", "twelve"), diffDocs(docs, known))).rejects.toMatchObject({ code: "permission-denied" });
    await write(phone, diffDocs(docs, { ...docs, "data/budget": { month: 50000 } }));
    expect((await phone.fetchAll()).docs["data/budget"]).toEqual({ month: 50000 });
  });

  it("stores the choices and extras, and an older app that hears of them cannot empty them", async () => {
    const phone = await device("jan", "thirteen");
    const extras = addFocusMinutes(
      addPages(writeList({}, "yoga", [{ id: "m1", name: "Cat cow", seconds: 40 }]), TODAY, 12),
      TODAY, "t1", 25,
    );
    const prefs = writePrefs({}, { look: "dark", hiddenPages: ["money"] });
    const docs = { ...toDocs(createEmptyState(TODAY)), "data/prefs": prefs, "data/extras": extras };
    await write(phone, diffDocs({}, docs));
    const back = (await (await device("jan", "fourteen")).fetchAll()).docs;
    expect(readPrefs(back["data/prefs"])).toMatchObject({ look: "dark", hiddenPages: ["money"] });
    expect(readExtras(back["data/extras"])).toEqual(readExtras(extras));

    const { ["data/prefs"]: p, ["data/extras"]: e, ...known } = back;
    expect([p, e].every(Boolean)).toBe(true);
    const wipe = diffDocs(back, known);
    expect(wipe.map((c) => c.doc).sort()).toEqual(["data/extras", "data/prefs"]);
    const older = await device("jan", "fifteen");
    for (const change of wipe) await expect(write(older, [change])).rejects.toMatchObject({ code: "permission-denied" });
    expect(diffDocs(back, (await phone.fetchAll()).docs)).toEqual([]);

    // A single field changed later goes as one write and leaves the rest
    const next = { ...back, "data/extras": addPages(back["data/extras"], TODAY, 3) };
    await write(phone, diffDocs(back, next));
    expect(readExtras((await phone.fetchAll()).docs["data/extras"])).toMatchObject({
      pagesRead: { [TODAY]: 15 }, focusByTask: { [TODAY]: { t1: 25 } },
    });
  });

  it("stores the Sticky list, and an older app that hears of it cannot empty it", async () => {
    const phone = await device("gil", "seven");
    let state = addSticky(addSticky(createEmptyState(TODAY), { id: "a", text: "a", kind: "note" }), { id: "b", text: "b", kind: "todo" });
    await write(phone, diffDocs({}, toDocs(state)));
    const removed = removeSticky(state, "a")!.state;
    await write(phone, diffDocs(toDocs(state), toDocs(removed)));
    state = removed;
    const { docs } = await phone.fetchAll();
    expect(fromDocs(docs, createEmptyState(TODAY))).toMatchObject({ sticky: state.sticky, removedStickyIds: ["a"] });

    // The app from before Sticky knows every other document: what it would "correct" is this one
    const { ["data/sticky"]: unknown, ...known } = docs;
    expect(unknown).toBeDefined();
    const wipe = diffDocs(docs, known);
    expect(wipe.map((c) => c.doc)).toEqual(["data/sticky"]);
    await expect(write(await device("gil", "eight"), wipe)).rejects.toMatchObject({ code: "permission-denied" });
    expect(diffDocs(docs, (await phone.fetchAll()).docs)).toEqual([]);
  });

  /* The rules in use until the owner publishes the new ones: the same file without the Sticky line.
     The real engine, the real reads and writes, and the real refusal */
  it("under the rules from before Sticky everything else syncs, and Sticky follows once they are published", async () => {
    const project = "demo-dayfold-before-sticky";
    const now = readFileSync("firestore.rules", "utf8");
    const old = now.replace(/^.*name == 'sticky'.*\n/m, "");
    expect(old).not.toBe(now);
    const publish = async (rules: string) =>
      (await initializeTestEnvironment({ projectId: project, firestore: { rules, host: "127.0.0.1", port: PORT } })).cleanup();
    await publish(old);

    const remote = await device("hal", "nine", project);
    const store = memory();
    let state: PlannerState = createEmptyState(TODAY);
    saveUserCopy(store, "hal", state, {}, null);
    let report: SyncReport | null = null;
    const open = () => {
      state = readUserCopy(store, "hal", TODAY)!;
      const engine = createSync({
        uid: "hal", remote, store, usage: createUsage(store, "usage", () => TODAY),
        host: {
          get: () => state, set: (next) => { state = next; }, online: () => true, visible: () => true,
          report: (r) => { report = r; },
        },
      });
      engine.start();
      return engine;
    };
    const edit = (engine: ReturnType<typeof open>, change: (s: PlannerState) => PlannerState) => {
      state = change(state);
      saveUserState(store, "hal", state);
      engine.changed();
    };
    const online = async () => (await remote.fetchAll()).docs;
    const waits = { timeout: PUSH_DELAY * 4, interval: 200 };

    let engine = open();
    edit(engine, (s) => addSticky({ ...s, dailyBudget: 7, waterGlasses: 4 }, { id: "a", text: "stays here", kind: "note" }));
    await expect.poll(() => report?.syncMessage, waits).toBe("Could not save sticky online. It is kept on this device.");
    let docs = await online();
    expect([docs["data/money"].budget, docs[`days/${TODAY}`].waterGlasses]).toEqual([7, 4]);
    expect(docs["data/sticky"]).toBeUndefined();
    // Reading and listening are allowed, so a change made later still goes both ways
    edit(engine, (s) => ({ ...s, dailyBudget: 9 }));
    await expect.poll(async () => (await online())["data/money"].budget, waits).toBe(9);
    const other = await device("hal", "ten", project);
    await other.transact(["data/settings"], (server) => [
      { doc: "data/settings", changes: [{ path: ["xp"], value: 42 }], seen: { ...server["data/settings"]?.seen, tablet: 1 } },
    ]);
    await expect.poll(() => state.xp, waits).toBe(42);
    engine.stop();

    await publish(now);
    engine = open();
    expect(state.sticky).toMatchObject([{ id: "a", text: "stays here" }]);
    await expect.poll(async () => (await online())["data/sticky"], waits).toBeDefined();
    docs = await online();
    expect(diffDocs(docs, toDocs(state))).toEqual([]);
    await expect.poll(() => report, waits).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
    engine.stop();
  });

  it("changes and removes single fields, and tells a listener", async () => {
    const remote = await device("dee", "three");
    const state = createInitialState(TODAY);
    const before = toDocs(state);
    await write(remote, diffDocs({}, before));
    const after = toDocs({ ...state, tasks: state.tasks.slice(1), todayMood: null, steps: 7 });

    let heard: Docs = {};
    let synced = false;
    const other = await device("dee", "four");
    const stop = other.listen({ days: null, data: null }, (batch) => {
      heard = { ...heard, ...batch.docs };
      synced ||= batch.synced;
    }, (error) => { throw error; });
    await expect.poll(() => synced).toBe(true);
    await write(remote, diffDocs(before, after));
    await expect.poll(() => diffDocs(after, heard).length, { timeout: 10000 }).toBe(0);
    stop();
  });
});
