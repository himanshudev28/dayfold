/*
 * One window leads. Windows of one browser, each with the real lead, the real sync
 * engine and the real storage code, and a phone on the same account. Random edits,
 * connection drops, hand-overs, windows that stop answering, are frozen or closed.
 * At the end every window, the phone, the device copy and the server must hold
 * exactly what was done: nothing lost, nothing counted twice.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLead, leadKey, markOf, PATIENCE } from "../src/lib/lead";
import { metaOf, saveUserCopy, userKey } from "../src/lib/cloud/sync";
import { addGlasses } from "../src/lib/day";
import { STORAGE_KEY } from "../src/lib/persist";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { addTask, createCloud, memory } from "./helpers/cloud";
import { rng, Tab, World, type Edit } from "./helpers/windows";

const KEY = userKey("u");
const DAY = "2027-03-10";
let world: World | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 2, 10, 9));
});
afterEach(() => {
  world?.restore();
  world = null;
  vi.useRealTimers();
});

const steps = (n: number): Edit => (s) => ({ ...s, steps: s.steps + n });
const glass: Edit = (s) => addGlasses(s, 1, "09:00");
/** The days gone by too: a random day may go on past midnight. */
const total = (now: number, s: PlannerState, of: (d: PlannerState["days"][string]) => number | undefined) =>
  Object.values(s.days).reduce((sum, d) => sum + (of(d) ?? 0), now);
const values = (s: PlannerState) => ({
  steps: total(s.steps, s, (d) => d.steps), water: total(s.waterGlasses, s, (d) => d.waterGlasses), minutes: total(s.focusMinutesToday, s, (d) => d.focusMinutes), flowers: s.gardenFlowers.reduce((a, b) => a + b, 0), day: s.currentDate, points: s.level * 100 + s.xp,
  tasks: [...new Set([...s.tasks, ...Object.values(s.days).flatMap((d) => d.tasks ?? [])].map((t) => t.id))].sort().join(),
});
const disk = (w: World, key: string): PlannerState => {
  const value = JSON.parse(w.disk.get(key)!);
  return key === STORAGE_KEY ? value : value.state;
};

/** A browser holding an account's copy, or a guest's planner, and a server if there is an account. */
function browser(seed: number, { guest = false, delay = [1, 30] as [number, number] } = {}) {
  const r = rng(seed);
  world = new World(r, delay);
  const first = createEmptyState(DAY);
  const key = guest ? STORAGE_KEY : KEY;
  if (guest) {
    world.disk.set(key, JSON.stringify(first));
    return { r, world, key, server: null, phone: null };
  }
  const { server } = createCloud({}, DAY);
  const copy = () => {
    const store = memory();
    saveUserCopy(store, "u", structuredClone(first), structuredClone(server.docs), { days: server.newest("days"), data: server.newest("data") });
    return store.data;
  };
  for (const [k, v] of copy()) world.disk.set(k, v);
  // A browser of its own
  const pocket = new World(r, [1, 2]);
  for (const [k, v] of copy()) pocket.disk.set(k, v);
  return { r, world, key, server, phone: Tab.open(pocket, key, server, r.pick(50, 800)) };
}

describe("the lead", () => {
  const two = async (seed = 1, over: Parameters<typeof browser>[1] = {}) => {
    const b = browser(seed, over);
    const a = Tab.open(b.world, b.key, b.server);
    await b.world.pass(500);
    const c = Tab.open(b.world, b.key, b.server, 200, false);
    await b.world.pass(500);
    return { ...b, a, b: c };
  };

  it("stays with the window in use, and goes to one that is edited or looked at", async () => {
    const t = await two();
    expect([t.a.lead.holds(), t.b.lead.holds()]).toEqual([true, false]);
    t.b.edit(steps(10));
    expect(t.b.state.steps).toBe(10); // at once, before it has the lead
    await t.world.pass(300);
    expect([t.a.lead.holds(), t.b.lead.holds()]).toEqual([false, true]);
    expect(t.a.state.steps).toBe(10);
    t.a.focus();
    await t.world.pass(300);
    expect([t.a.lead.holds(), t.b.lead.holds()]).toEqual([true, false]);
  });

  it("two windows offline, six glasses, both back online: six, everywhere", async () => {
    const t = await two();
    for (const w of [t.a, t.b]) w.connect(false);
    for (let i = 0; i < 6; i += 1) {
      (i % 2 ? t.b : t.a).edit(glass);
      await t.world.pass(400);
    }
    for (const w of [t.a, t.b]) w.connect(true);
    await t.world.pass(60_000);
    expect([t.a, t.b, t.phone!].map((w) => w.state.waterGlasses)).toEqual([6, 6, 6]);
    expect(t.server!.docs[`days/${DAY}`].waterGlasses).toBe(6);
  });

  it("goes to a window that can be seen when the one that has it is hidden, or nobody would listen to the server", async () => {
    const t = await two();
    t.b.focus();
    await t.world.pass(500);
    t.a.focus();
    await t.world.pass(500);
    expect([t.a.visible, t.b.visible, t.a.lead.holds()]).toEqual([true, true, true]);
    t.a.edit(steps(10));
    t.a.hide();
    await t.world.pass(1000);
    expect([t.a.lead.holds(), t.b.lead.holds()]).toEqual([false, true]);
    t.phone!.edit(steps(5));
    await t.world.pass(10_000);
    expect([t.a, t.b, t.phone!].map((w) => w.state.steps)).toEqual([15, 15, 15]);
    // With none in view it stays where it is
    t.b.hide();
    await t.world.pass(1000);
    expect(t.b.lead.holds()).toBe(true);
  });

  it("with storage full, windows do not tell each other the same for ever, nor go back to an older planner", async () => {
    for (const guest of [true, false]) for (const count of [2, 3]) {
      const b = browser(5, { guest, delay: [1, 10] });
      const tabs = Array.from({ length: count }, (_, i) => Tab.open(b.world, b.key, b.server, 200, i === 0));
      await b.world.pass(1000);
      tabs[0].edit(steps(10));
      await b.world.pass(5000);
      let busy = 0;
      const room: (() => void)[] = [];
      for (const t of tabs) {
        const { setItem } = t.win.store;
        room.push(() => void (t.win.store.setItem = setItem));
        t.win.store.setItem = (k, v) => {
          if (k !== b.key && !k.includes(":left:")) return setItem(k, v);
          busy += 1;
          throw new Error("full");
        };
        for (const c of t.win.channels as Set<{ postMessage?: (m: unknown) => void }>) {
          const post = c.postMessage!;
          c.postMessage = (m) => (busy++, post(m));
        }
      }
      tabs[0].edit(steps(1));
      await b.world.pass(2000);
      tabs[1].edit(steps(100));
      await b.world.pass(2000);
      expect(tabs.map((t) => t.state.steps).slice(0, 2)).toEqual([11, 111]);
      tabs[0].edit(steps(1000));
      await b.world.pass(5000);
      expect(tabs.map((t) => t.state.steps).slice(0, 2)).toEqual([1111, 111]);
      expect(tabs[0].lead.holds()).toBe(true);
      busy = 0;
      await b.world.pass(60_000);
      expect(busy, `${count} windows`).toBeLessThan(guest ? 3 : 30); // sync tries again now and then
      // There is room again
      room.forEach((again) => again());
      tabs[1].edit(steps(10_000));
      await b.world.pass(5000);
      expect([...tabs.map((t) => t.state), disk(b.world, b.key)].map((s) => s.steps)).toEqual(Array(count + 1).fill(11_111));
      b.world.restore();
    }
  });

  it("what is added before the lead has come is there once, also when the stored planner cannot be read", async () => {
    for (const raw of ['{"broken', '{"currentDate":1}', `{"mark":["old",{"old":3},5],"broken`]) {
      const b = browser(1, { guest: true });
      b.world.disk.set(b.key, raw);
      const t = Tab.open(b.world, b.key, null);
      const was = values(t.state);
      t.edit(steps(10));
      t.edit(addTask("once"));
      await b.world.pass(2000);
      for (const s of [t.state, disk(b.world, b.key)]) {
        expect(values(s).steps).toBe(was.steps + 10);
        expect(s.tasks.filter((x) => x.id === "once")).toHaveLength(1);
      }
      b.world.restore();
    }
  });

  it("is the guest planner's too", async () => {
    const t = await two(3, { guest: true });
    for (let i = 0; i < 6; i += 1) (i % 2 ? t.b : t.a).edit(glass); // in one go
    await t.world.pass(3000);
    expect([t.a.state, t.b.state, disk(t.world, STORAGE_KEY)].map((s) => s.waterGlasses)).toEqual([6, 6, 6]);
  });

  it("a window without it never writes the planner or its sync notes", async () => {
    const t = await two();
    const writes: string[] = [];
    const set = t.b.win.store.setItem;
    t.b.win.store.setItem = (k, v) => (writes.push(k), set(k, v));
    t.a.edit(steps(10));
    t.phone!.edit(steps(5));
    t.b.hide();
    await t.world.pass(200_000);
    expect(t.b.state.steps).toBe(15);
    expect(writes).toEqual([]);
  });

  it("goes on with the next window when the leading one is closed, edits and all", async () => {
    const t = await two();
    t.a.edit(steps(10));
    t.a.close(); // before it was written in its own time
    await t.world.pass(1000); // a hidden window lets one that can be seen go first
    expect(t.b.lead.holds()).toBe(true);
    t.b.edit(steps(10));
    await t.world.pass(60_000);
    expect([t.b.state.steps, t.phone!.state.steps, disk(t.world, KEY).steps]).toEqual([20, 20, 20]);
  });

  it("keeps an edit made in a window that is closed before the lead has come", async () => {
    const t = await two(1, { delay: [20, 30] });
    t.a.edit(steps(10));
    await t.world.pass(1000);
    t.b.edit(steps(10));
    t.b.close();
    await t.world.pass(60_000);
    expect([t.a.state.steps, t.phone!.state.steps, disk(t.world, KEY).steps]).toEqual([20, 20, 20]);
  });

  it("is taken from a window that does not answer, which is refused when it wakes", async () => {
    const t = await two();
    t.a.edit(steps(1)); // not written yet
    t.a.stall();
    await t.world.pass(5);
    t.b.edit(steps(10));
    await t.world.pass(PATIENCE - 100);
    expect(t.b.lead.holds()).toBe(false);
    await t.world.pass(300);
    expect(t.b.lead.holds()).toBe(true);
    const old = t.a.engine!;
    t.a.wake();
    await t.world.pass(60_000);
    // Its edit was not lost: it was made again under the next lead
    expect([t.a, t.b, t.phone!].map((w) => w.state.steps)).toEqual([11, 11, 11]);
    expect(t.a.engine).not.toBe(old);
  });

  it("is not passed on to a window that asked for it long ago", async () => {
    const posted: object[] = [];
    const channel = { onmessage: null as ((e: MessageEvent) => void) | null, postMessage: (m: object) => void posted.push(m), close() {} };
    const answers: ((lock: object | null) => unknown)[] = [];
    const lead = createLead({
      key: KEY,
      env: { store: memory(), locks: { request: (_n: string, _o: object, cb: (l: object | null) => unknown) => new Promise(() => answers.push(cb)) } as never, open: () => channel },
      host: { apply() {}, save: () => true, stop() {}, record: () => "", adopt() {}, ready() {}, start() {}, visible: () => true, difference: () => null, add: (s) => s },
    });
    const joined = lead.join();
    channel.onmessage!({ data: { ask: "another", at: Date.now() } } as MessageEvent); // old news, heard while trying
    answers[0](null); // and some window leads already
    expect(await joined).toBe(false);
    const taken = lead.take();
    answers[1]({});
    expect(await taken).toBe(true);
    await vi.advanceTimersByTimeAsync(PATIENCE * 2);
    expect(lead.holds()).toBe(true);
    expect(posted.filter((m) => "give" in m)).toEqual([]);
  });

  it("goes on from a planner it hears of too late, and makes its own edits again on that", async () => {
    const at = Date.now();
    const planner = (by: string, has: Record<string, number>, term: number, steps: number) => JSON.stringify({ mark: [by, has, term], steps });
    for (const sent of [false, true]) {
      const store = memory();
      store.setItem(KEY, planner("first", { first: 9 }, at - 2000, 20));
      const channel = { onmessage: null as ((e: MessageEvent) => void) | null, postMessage() {}, close() {} };
      let on = { steps: 0 };
      const lead = createLead({
        key: KEY,
        env: { store, locks: { request: (_n: string, _o: object, cb: (l: object) => unknown) => Promise.resolve(cb({})) } as never, open: () => channel },
        host: {
          apply: (edit) => void (on = edit(on as never)), adopt: (raw) => void (on = JSON.parse(raw)),
          save: () => lead.write((mark) => (store.setItem(KEY, JSON.stringify({ mark, steps: on.steps })), true)),
          stop() {}, record: () => "", ready() {}, start() {}, visible: () => true, difference: () => null, add: (s) => s,
        },
      });
      const taken = lead.take();
      await vi.advanceTimersByTimeAsync(200);
      expect(await taken).toBe(true);
      lead.edit(steps(1));
      if (sent) {
        lead.write(() => true);
        lead.sending();
      }
      // Another window led in between, added 10, handed that to someone who was gone, and closed
      channel.onmessage!({ data: { give: "someone", at, record: planner("between", { first: 9, between: 1 }, at - 1000, 30), next: [] } } as never);
      // What is with the server already stays what it goes on from
      expect(on.steps).toBe(sent ? 21 : 31);
      expect(lead.holds()).toBe(true);
      if (!sent) expect(markOf(store.getItem(KEY))![1]).toMatchObject({ first: 9, between: 1 });
      lead.close();
    }
  });

  /** One window alone with its storage, where the test plays all the others. Locks are always free. */
  function single(stored: string) {
    const store = memory();
    store.setItem(KEY, stored);
    const channel = { onmessage: null as ((e: MessageEvent) => void) | null, postMessage() {}, close() {} };
    const on = { steps: JSON.parse(stored).steps as number };
    const lead = createLead({
      key: KEY,
      env: { store, locks: { request: (_n: string, _o: object, cb: (l: object) => unknown) => Promise.resolve(cb({})) } as never, open: () => channel },
      host: {
        apply: (edit) => void (on.steps = edit(on as never).steps),
        adopt: (raw) => void (on.steps = JSON.parse(raw).steps),
        save: () => lead.write((mark) => (store.setItem(KEY, JSON.stringify({ mark, steps: on.steps })), true)),
        difference: (_raw, _before, edits) => String(edits.reduce((s, edit) => edit(s), { steps: 0 } as PlannerState).steps),
        add: (s, by) => ({ ...s, steps: s.steps + Number(by) }),
        stop() {}, record: () => "", ready() {}, start() {}, visible: () => true,
      },
    });
    return { store, on, lead, hear: (data: object) => channel.onmessage!({ data } as MessageEvent) };
  }
  const planner = (by: string, has: Record<string, number>, term: number, steps: number) => JSON.stringify({ mark: [by, has, term], steps });

  it("goes on from the planner it was opened with, not from an older one written over it since", async () => {
    const at = Date.now();
    const t = single(planner("last", { first: 1, last: 1 }, at - 1000, 60));
    // A window wakes that does not know yet that it lost the lead, and saves
    const old = planner("first", { first: 2 }, at - 5000, 20);
    t.store.setItem(KEY, old);
    t.lead.heard(KEY, old);
    void t.lead.take();
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.lead.holds()).toBe(true);
    expect(t.on.steps).toBe(60);
    expect(JSON.parse(t.store.getItem(KEY)!).steps).toBe(60);
    t.lead.close();
  });

  it("counts an edit once that it left beside the planner itself, collected, and had to make again", async () => {
    const at = Date.now();
    const t = single(planner("first", { first: 1 }, at - 5000, 20));
    const left = () => [...t.store.data.keys()].filter((k) => k.includes(":left:")).length;
    t.lead.edit(steps(1)); // waits for the lead
    t.lead.freeze(); // put aside before it came
    expect(left()).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect([t.on.steps, t.lead.holds(), left()]).toEqual([21, true, 0]);
    // Only now it hears of another save of the window before
    t.hear({ give: "someone", at, record: planner("first", { first: 2 }, at - 4000, 30), next: [] });
    expect(t.on.steps).toBe(31);
    t.lead.close();
  });

  it("an edit saved long ago is not lost to a window that wakes after that and saves", async () => {
    for (const [secs, others] of [[30, 1], [61, 1], [3600, 1], [3600, 60]]) {
      const at = Date.now();
      // Every page that saved is named, until the list is full
      const before = Object.fromEntries(Array.from({ length: others }, (_, i) => [`was${i}`, 1]).slice(-39));
      const t = single(planner("first", { ...before, first: 1 }, at - 5000, 20));
      void t.lead.take();
      await vi.advanceTimersByTimeAsync(1000);
      t.lead.edit(steps(1));
      t.lead.write((mark) => (t.store.setItem(KEY, JSON.stringify({ mark, steps: t.on.steps })), true));
      await vi.advanceTimersByTimeAsync(secs * 1000);
      // It hung with an edit of its own, and has not heard that it lost the lead
      const late = planner("first", { ...before, first: 2 }, at - 5000, 30);
      t.store.setItem(KEY, late);
      t.lead.heard(KEY, late);
      expect([t.on.steps, t.lead.holds()], `${secs} s, ${others} others`).toEqual([31, true]);
      t.lead.close();
    }
  });

  it("does not make an edit again that is in a planner so many windows later that its own is not named any more", async () => {
    const t = single(planner("first", { first: 1 }, Date.now() - 5000, 20));
    void t.lead.take();
    await vi.advanceTimersByTimeAsync(1000);
    t.lead.edit(steps(1));
    t.lead.write((mark) => (t.store.setItem(KEY, JSON.stringify({ mark, steps: t.on.steps })), true));
    await vi.advanceTimersByTimeAsync(3600_000);
    const later = Date.now();
    const theirs = planner("w39", Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`w${i}`, 1])), later, 61);
    t.store.setItem(leadKey(KEY), `${later}:w39`);
    t.store.setItem(KEY, theirs);
    t.lead.heard(KEY, theirs);
    await vi.advanceTimersByTimeAsync(1000);
    void t.lead.take();
    await vi.advanceTimersByTimeAsync(1000);
    expect([t.on.steps, t.lead.holds()]).toEqual([61, true]);
    t.lead.close();
  });

  it("knows an edit by every save it was in", async () => {
    const at = Date.now();
    const t = single(planner("first", { first: 1 }, at - 5000, 20));
    void t.lead.take();
    await vi.advanceTimersByTimeAsync(1000);
    t.lead.edit(steps(1));
    t.lead.write((mark) => (t.store.setItem(KEY, JSON.stringify({ mark, steps: t.on.steps })), true));
    const [, had] = markOf(t.store.getItem(KEY))!;
    // A planner without it, so it is made again, in a later save
    t.hear({ give: "someone", at, record: planner("first", { first: 2 }, at - 4000, 30), next: [] });
    expect(t.on.steps).toBe(31);
    // Another window had gone on from the earlier save all the same, and now leads
    const theirs = planner("other", { ...had, first: 2, other: 1 }, Date.now() + 10, 131);
    t.store.setItem(leadKey(KEY), `${Date.now() + 10}:other`);
    t.store.setItem(KEY, theirs);
    t.lead.heard(KEY, theirs);
    await vi.advanceTimersByTimeAsync(1000);
    void t.lead.take();
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.on.steps).toBe(131);
    t.lead.close();
  });

  it("knows by a planner from a later lead that it has lost its own, and does not go on from that", async () => {
    const t = single(planner("first", { first: 1 }, Date.now() - 5000, 20));
    void t.lead.take();
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.lead.holds()).toBe(true);
    const fence = t.store.getItem(leadKey(KEY));
    await vi.advanceTimersByTimeAsync(5000); // it sleeps, and others lead
    t.hear({ give: "third", at: Date.now() - 3000, record: planner("second", { first: 1, second: 1 }, Date.now() - 4000, 50), next: [] });
    expect(t.lead.holds()).toBe(false);
    expect(t.store.getItem(leadKey(KEY))).toBe(fence); // no lead of its own over that of the third
    t.lead.close();
  });

  it("takes what a window on an older Dayfold saved, also when that passed the mark on", async () => {
    const t = single(planner("first", { first: 1 }, Date.now() - 5000, 20));
    t.lead.edit(steps(1));
    await vi.advanceTimersByTimeAsync(1000);
    const mine = t.store.getItem(KEY)!;
    expect(JSON.parse(mine).steps).toBe(21);
    expect(t.lead.heard(KEY, JSON.stringify({ steps: 30 }))).toBe(true);
    expect(t.lead.heard(KEY, JSON.stringify({ ...JSON.parse(mine), steps: 30 }))).toBe(true);
    t.lead.close();
  });

  it("a write of a window that lost it is refused by the fence alone", () => {
    const store = memory();
    const saved: unknown[] = [];
    const lead = createLead({
      key: KEY,
      env: { store, locks: { request: (_n: string, _o: object, cb: (l: object) => unknown) => Promise.resolve(cb({})) } as never, open: () => ({ onmessage: null, postMessage() {}, close() {} }) },
      host: { apply() {}, save: () => true, stop: () => void saved.push("stopped"), record: () => "", adopt() {}, ready() {}, start() {}, visible: () => true, difference: () => null, add: (s) => s },
    });
    return lead.take().then(() => {
      expect(lead.write(() => true)).toBe(true);
      store.setItem(leadKey(KEY), `${Date.now() + 1}:another`);
      expect(lead.write(() => (saved.push("wrote"), true))).toBe(false);
      expect(saved).toEqual(["stopped"]);
    });
  });

  it("a focus timer that ends is credited once, whichever windows are open", async () => {
    for (const hidden of [false, true]) {
      const t = await two(7 + Number(hidden));
      t.a.timer(5000);
      await t.world.pass(1000);
      if (hidden) t.a.hide();
      else t.b.focus();
      await t.world.pass(60_000);
      for (const w of [t.a, t.b]) expect(values(w.state)).toMatchObject({ minutes: 25, flowers: 1 });
      expect(t.a.settled + t.b.settled).toBe(1);
      world!.restore();
    }
  });

  it("every window leads where the browser has no locks", async () => {
    const b = browser(1);
    const env = vi.spyOn(Object.getPrototypeOf(Tab.open(b.world, b.key, b.server).win), "env");
    env.mockImplementation(function (this: { store: never }) {
      return { store: this.store, locks: null, open: () => null };
    } as never);
    const [x, y] = [0, 1].map(() => Tab.open(b.world, b.key, b.server));
    await b.world.pass(100);
    expect([x.lead.holds(), y.lead.holds()]).toEqual([true, true]);
    x.edit(steps(10));
    await b.world.pass(3000);
    expect(markOf(b.world.disk.get(KEY)!)).toBeNull();
    expect(b.world.disk.get(leadKey(KEY)) ?? "").not.toContain(x.lead.id);
    env.mockRestore();
  });
});

interface Chances {
  guest?: boolean;
  /** A window stops answering for up to six seconds. */
  stall?: number;
  freeze?: number;
  close?: number;
  delay?: [number, number];
  /** The longest a window does not answer, and the longest it is frozen. */
  asleep?: [number, number];
  /** At times nothing happens for a minute or so. */
  quiet?: number;
  /** The day ends half a minute after the start. */
  midnight?: boolean;
  /** So many windows have saved this planner before. */
  before?: number;
}

/** One random day. Returns what was done and where it ended up. */
async function run(seed: number, { guest, stall = 0, freeze = 0, close = 0, delay, asleep = [6000, 20_000], quiet = 0, midnight, before }: Chances) {
  vi.setSystemTime(midnight ? new Date(2027, 2, 10, 23, 59, 30) : new Date(2027, 2, 10, 9));
  const b = browser(seed, { guest, delay });
  const { r, world: w, key, server, phone } = b;
  if (before) {
    const has = Object.fromEntries(Array.from({ length: before }, (_, i) => [`was${i}`, 1]));
    w.disk.set(key, JSON.stringify({ mark: [`was${before - 1}`, has, Date.now() - 100_000], ...JSON.parse(w.disk.get(key)!) }));
  }
  const net = r.pick(50, 1500);
  const windows = () => Tab.of(w);
  const open = () => Tab.open(w, key, server, net, r.chance(0.7));
  open();
  await w.pass(r.pick(0, 1000));
  for (let i = r.pick(1, 2); i > 0; i -= 1) open();
  await w.pass(r.pick(0, 1000));
  const log: string[] = [];
  const note = (what: string) => log.push(`${Date.now() % 1e7} ${what}`);

  const want = { steps: 0, water: 0, minutes: 0, flowers: 0, day: midnight ? "2027-03-11" : DAY, points: createEmptyState(DAY).level * 100 + createEmptyState(DAY).xp, tasks: [] as string[] };
  let timerUntil = 0;
  for (let k = r.pick(10, 40); k > 0; k -= 1) {
    const all = windows();
    const tab = phone && r.chance(0.2) ? phone : all[r.pick(0, all.length - 1)];
    const n = all.indexOf(tab);
    const d = r.next();
    // A window that is asleep takes the click when it wakes; one that is closed asleep never had it
    if (tab.win.awake) {
      if (d < 0.5) {
        want.steps += 10;
        tab.edit(steps(10));
      } else if (d < 0.6 && want.water < 12) {
        want.water += 1;
        want.points += 4;
        tab.edit(glass);
      } else if (tab !== phone && d < 0.68 && Date.now() > timerUntil) {
        const ms = r.pick(200, 8000);
        // A planner has one timer. This one may be set in a window that sleeps, and get there when it wakes
        timerUntil = Date.now() + ms + Math.max(...asleep);
        want.minutes += 25;
        want.flowers += 1;
        want.points += 18;
        tab.timer(ms);
      } else {
        want.tasks.push(`t${k}`);
        tab.edit(addTask(`t${k}`));
      }
      note(`edit ${n} ${d.toFixed(2)}`);
      if (r.chance(0.1)) await w.pass(r.pick(0, 20)); // or what follows comes in the same moment
    }
    if (r.chance(0.12)) {
      const on = r.chance(0.5);
      note(`online ${on}`);
      windows().forEach((t) => t.connect(on));
    }
    const other = windows()[r.pick(0, windows().length - 1)];
    const m = windows().indexOf(other);
    if (r.chance(0.15)) { note(`focus ${m}`); other.focus(); }
    if (r.chance(0.1)) { note(`hide ${m}`); other.hide(); }
    if (r.chance(stall) && other.win.awake) {
      note(`stall ${m}`);
      other.stall();
      w.later(r.pick(50, asleep[0]), () => other.wake());
    } else if (r.chance(freeze) && other.win.awake) {
      note(`freeze ${m}`);
      other.freeze();
      w.later(r.pick(50, asleep[1]), () => other.wake());
    } else if (r.chance(close) && other.win.awake) {
      note(`close ${m}`);
      other.close();
      if (!windows().length || r.chance(0.5)) {
        await w.pass(r.pick(200, 2000)); // a page takes that long to load
        open();
      }
    }
    await w.pass(r.chance(quiet) ? r.pick(20_000, 90_000) : r.pick(0, 3) === 0 ? r.pick(500, 6000) : r.pick(0, 400));
  }
  windows().forEach((t) => (t.connect(true), t.wake()));
  await w.pass(Math.max(25_000, ...asleep.map((ms) => ms + 5000)));
  windows()[0].focus();
  phone?.focus();
  await w.pass(150_000);

  const right = JSON.stringify({ ...want, tasks: want.tasks.sort().join() });
  const got = [...windows(), ...(phone ? [phone] : [])].map((t) => values(t.state));
  got.push(values(disk(w, key)));
  const online = { steps: 0, waterGlasses: 0, focusMinutes: 0 };
  for (const [name, doc] of Object.entries(server?.docs ?? {})) {
    if (name.startsWith("days/")) for (const k of Object.keys(online) as (keyof typeof online)[]) online[k] += Number(doc[k] ?? 0);
  }
  const ok =
    got.every((g) => JSON.stringify(g) === right) &&
    (!server || (online.steps === want.steps && online.waterGlasses === want.water && online.focusMinutes === want.minutes)) &&
    windows().filter((t) => t.lead.holds()).length === 1;
  const unsent = phone ? Object.keys(metaOf(windows().find((t) => t.lead.holds())?.win.store ?? memory(), "u").inFlight).length : 0;
  w.restore();
  return { ok: ok && !unsent, report: { seed, right, got: got.map((g) => JSON.stringify(g)), online, unsent, leads: windows().map((t) => t.lead.holds()), log } };
}

describe("random days", () => {
  // LEAD_RUNS=200 for a long look, and LEAD_FROM=1000 for other days
  const from = Number(process.env.LEAD_FROM ?? 0);
  const days = Number(process.env.LEAD_RUNS ?? 5);
  const LONG: Chances = { asleep: [150_000, 200_000], quiet: 0.2, stall: 0.15, freeze: 0.1, close: 0.05 };
  const VERY_SLOW: Chances = { stall: 0.2, freeze: 0.2, close: 0.2, delay: [20, 300] };
  const cases: [string, Chances][] = [
    ["the lead handed over", {}],
    ["the lead stolen from a window that does not answer", { stall: 0.15 }],
    ["windows frozen by the browser and woken", { freeze: 0.15 }],
    ["windows closed and opened", { close: 0.15 }],
    ["all of it, on a guest planner", { guest: true, stall: 0.1, freeze: 0.1, close: 0.1 }],
    ["all of it, signed in", { stall: 0.1, freeze: 0.1, close: 0.1 }],
    ["all of it, in a slow browser", { stall: 0.1, freeze: 0.1, close: 0.1, delay: [10, 120] }],
    ["windows asleep for minutes, signed in", { ...LONG, stall: 0.1, close: 0.05 }],
    ["windows asleep for minutes, past midnight, on a guest planner", { ...LONG, guest: true, midnight: true }],
    ["windows asleep for minutes, with a full list of earlier ones", { ...LONG, guest: true, before: 40, delay: [10, 120] }],
    ["all of it, in a very slow browser", VERY_SLOW],
  ];
  // Found by an audit: an edit lost to a window that hung for over a minute, and a focus session sent by two windows
  it.each([[57_721_511_164, { ...LONG, guest: true, midnight: true }], [75_910_331_172, VERY_SLOW]] as [number, Chances][])("day %i is exact", async (seed, chances) => {
    const { ok, report } = await run(seed, chances);
    expect(ok, JSON.stringify(report, null, 1)).toBe(true);
  }, 60_000);

  for (const [i, [name, chances]] of cases.entries()) {
    it(`${name}: everything done is there, once`, async () => {
      const bad: unknown[] = [];
      for (let n = 1; n <= days; n += 1) {
        vi.clearAllTimers(); // puts the clock right too, so the day is set after it
        const { ok, report } = await run((i * 100_000 + n + from) * 7919, chances);
        if (!ok) bad.push(report);
      }
      if (process.env.LEAD_RUNS) console.log(`${name}: ${days - bad.length} of ${days} exact`);
      expect(bad.slice(0, 1), `${bad.length} of ${days} days went wrong`).toEqual([]);
    }, days * 60_000); // ample: one that is cut off would go on beside the next, on the same clock
  }
});
