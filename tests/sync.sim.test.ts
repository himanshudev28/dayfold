/*
 * Random lives of two or three devices on one account, run against the real
 * engine: offline spells, midnight, wrong clocks, crashes between storage
 * writes, answers that never arrive, snapshots that arrive late, two changes
 * inside one item. At the end every device must equal the server, writing must
 * have stopped, and nothing may be lost that only one device touched.
 *
 *   SIM_SEEDS=5000 [SIM_FROM=1] [SIM_ALL=1] npx vitest run tests/sync.sim.test.ts
 *   SEED=42 [SIM_MIX=0..3] npx vitest run tests/sync.sim.test.ts     prints that run
 */
import { afterEach, expect, it, vi } from "vitest";
import { diffDocs, type Docs } from "../src/lib/cloud/merge";
import { toDocs } from "../src/lib/cloud/shape";
import { userKey } from "../src/lib/cloud/sync";
import { addDays } from "../src/lib/dates";
import { gainXp } from "../src/lib/day";
import type { PlannerState } from "../src/lib/types";
import { createCloud, micro, task, type Client } from "./helpers/cloud";

const START = "2027-03-10";
const MIXES = [
  {},
  { midnight: true },
  { offline: true, midnight: true },
  { offline: true, midnight: true, crash: true, clock: true },
];
type Mix = { offline?: boolean; midnight?: boolean; crash?: boolean; clock?: boolean };

/* Timers that run only when the simulation says so */
let now = 0;
let ids = 0;
let timers: { id: number; at: number; run: () => void }[] = [];
function fakeTimers() {
  now = 0;
  timers = [];
  vi.stubGlobal("setTimeout", (run: () => void, ms = 0) => {
    const id = ++ids;
    timers.push({ id, at: now + ms, run });
    return id;
  });
  vi.stubGlobal("clearTimeout", (id: number) => {
    timers = timers.filter((t) => t.id !== id);
  });
}
async function fire() {
  if (!timers.length) return false;
  timers.sort((a, b) => a.at - b.at || a.id - b.id);
  const next = timers.shift()!;
  now = Math.max(now, next.at);
  next.run();
  await micro();
  return true;
}
afterEach(() => void vi.unstubAllGlobals());

interface Device extends Client { name: string; skew: number }

/* `plain` is the first simulator, kept so that the seeds it once failed still replay */
async function live(seed: number, mix: Mix, plain = false) {
  let x = (seed * 2654435761) % 2147483647 || 1;
  const random = () => (x = (x * 48271) % 2147483647) / 2147483647;
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
  fakeTimers();
  const log: string[] = [];
  let last = "";
  /* ID=<item> shows where that item is, and on whom, after each step */
  const say = (line: string) => {
    log.push(line);
    const id = env.ID;
    if (!id) return;
    const where = (docs: Docs) =>
      Object.entries(docs)
        .flatMap(([name, doc]) => {
          const found = [doc.tasks, (doc.goals as { items?: Docs } | undefined)?.items?.g?.milestones]
            .map((list) => (list as { items?: Docs } | undefined)?.items?.[id])
            .find(Boolean);
          return found ? [`${name.slice(5)}:${found.title ?? found.text}${found.done ? "*" : ""}${found.starred ? "s" : ""}`] : [];
        })
        .join(",");
    const all = `S=${where(server.docs)} ${devices
      .map((d) => `${d.name}=${where(toDocs(d.state))}/${where(JSON.parse(d.store.getItem(userKey("u"))!).base)}`)
      .join(" ")}`;
    if (all !== last) log.push(`      ${(last = all)}`);
  };

  const cloud = createCloud(
    {
      goals: [{ id: "g", shortTitle: "g", title: "g", tagline: "t", tone: "blue", milestones: [] }],
      savingsJars: [{ id: "j", saved: 0, target: 1e6 }] as unknown as PlannerState["savingsJars"],
    },
    START,
  );
  const { server } = cloud;
  let trueDay = START;
  const devices: Device[] = Array.from({ length: 2 + (seed % 2) }, (_, i) =>
    Object.assign(cloud.device(), { name: "ABC"[i], skew: 0 }),
  );
  const dayOf = (d: Device) => addDays(trueDay, d.skew);

  /* What must still be true at the end */
  const added: string[] = [];
  const deleted = new Map<string, string>(); // id -> who deleted it
  const ticked = new Set<string>();
  const unticked = new Set<string>();
  /** field -> the devices that changed it, and the last value one of them gave it */
  const changed: Record<string, { by: Set<string>; value: unknown }> = {};
  const note = (d: Device, field: string, value: unknown) => {
    const entry = (changed[field] ??= { by: new Set(), value });
    entry.by.add(d.name);
    entry.value = value;
  };

  /** Times the running totals were added to, on any device. */
  let taps = 0;

  let count = 0;
  function edit(d: Device) {
    const s = d.state;
    const id = (kind: string) => `${kind}-${d.name}${++count}`;
    const open = s.tasks.filter((t) => !t.done);
    const steps = s.goals[0].milestones;
    const goal = (milestones: typeof steps) => ({ ...s, goals: [{ ...s.goals[0], milestones }] });
    const onTask = (taskId: string, patch: object) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
    });
    let next: PlannerState = s;
    let record = () => {};
    const adds = (kind: string, make: (key: string) => PlannerState) => {
      const key = id(kind);
      next = make(key);
      record = () => void added.push(key);
      say(`${d.name} adds ${key} on ${s.currentDate}`);
    };
    const kind = pick([
      "task", "task", "tick", "tick", "star", "rename", "note", "expense", "journal", "event",
      "shared", "msadd", "msadd", "msdel", "msdone", "msname", "budget", "water",
      ...(plain ? [] : ["untick", "stardone", "budget", "del"]),
    ]);
    if (kind === "task") adds("t", (key) => ({ ...s, tasks: [...s.tasks, task(key)] }));
    else if (kind === "note") adds("n", (key) => ({ ...s, notes: [...s.notes, { id: key, time: "10:00", text: key }] }));
    else if (kind === "expense") {
      adds("e", (key) => ({ ...s, expenses: [{ id: key, label: key, amount: 5, category: "Food", time: "1" }, ...s.expenses] }));
    } else if (kind === "journal") {
      adds("j", (key) => ({
        ...s,
        journalEntries: [{ id: key, date: "x", dateKey: s.currentDate, title: key, body: "", mood: "Good", tags: [] }, ...s.journalEntries],
      }));
    } else if (kind === "event") {
      adds("c", (key) => ({
        ...s,
        calendarEvents: [...s.calendarEvents, { id: key, date: s.currentDate, title: key, category: "Me", tone: "violet", kind: "event" }],
      }));
    } else if (kind === "shared") {
      adds("s", (key) => ({ ...s, sharedLists: [{ id: key, list: "chores", text: key, assigneeId: "x", done: false }, ...s.sharedLists] }));
    } else if (kind === "msadd") adds("m", (key) => goal([...steps, { id: key, text: key, done: false }]));
    else if (kind === "untick" || kind === "stardone") {
      const done = s.tasks.filter((t) => t.done);
      if (!done.length) return;
      const t = pick(done);
      if (kind === "untick") {
        next = onTask(t.id, { done: false });
        record = () => void unticked.add(t.id);
      } else {
        next = onTask(t.id, { starred: !t.starred });
        record = () => note(d, `${t.id}.starred`, !t.starred);
      }
      say(`${d.name} ${kind}s ${t.id} on ${s.currentDate}`);
    } else if (kind === "del") {
      if (!open.length) return;
      const t = pick(open);
      next = { ...s, tasks: s.tasks.filter((y) => y.id !== t.id) };
      record = () => void deleted.set(t.id, d.name);
      say(`${d.name} deletes ${t.id} on ${s.currentDate}`);
    } else if (kind === "tick" || kind === "star" || kind === "rename") {
      if (!open.length) return;
      const t = pick(open);
      if (kind === "tick") {
        next = onTask(t.id, { done: true });
        record = () => void ticked.add(t.id);
      } else if (kind === "star") {
        next = onTask(t.id, { starred: !t.starred });
        record = () => note(d, `${t.id}.starred`, !t.starred);
      } else {
        const title = id("title");
        next = onTask(t.id, { title });
        record = () => note(d, `${t.id}.title`, title);
      }
      say(`${d.name} ${kind}s ${t.id} on ${s.currentDate}`);
    } else if (kind === "msdel" || kind === "msdone" || kind === "msname") {
      if (!steps.length) return;
      const m = pick(steps);
      if (kind === "msdel") {
        next = goal(steps.filter((y) => y.id !== m.id));
        record = () => void deleted.set(m.id, d.name);
      } else {
        const patch = kind === "msdone" ? { done: !m.done } : { text: id("text") };
        next = goal(steps.map((y) => (y.id === m.id ? { ...y, ...patch } : y)));
        record = () => note(d, `${m.id}.${Object.keys(patch)[0]}`, Object.values(patch)[0]);
      }
      say(`${d.name} ${kind} ${m.id}`);
    } else if (kind === "budget") {
      const dailyBudget = 100 + ++count;
      next = { ...s, dailyBudget };
      record = () => note(d, "budget", dailyBudget);
    } else {
      next = gainXp({
        ...s,
        waterGlasses: Math.min(12, s.waterGlasses + 1),
        steps: s.steps + 10,
        savingsJars: s.savingsJars.map((j) => ({ ...j, saved: j.saved + 5 })),
      }, 30);
      record = () => void (taps += 1);
      say(`${d.name} adds to the totals on ${s.currentDate}`);
    }
    if (!d.store.dead) record(); // an edit the dead app never stored is rightly gone
    d.state = next;
    d.commit();
  }

  /* One thing the network does for this device */
  async function network(d: Device) {
    if (!d.online) return false;
    const acts: (() => void)[] = [];
    const op = d.ops[0];
    if (op) {
      const finish = (lose: boolean) => () => {
        try {
          if (!op.applied) {
            op.run();
            op.applied = true;
            say(`${d.name} commit ${op.names.join(" ")}`);
            if (!lose) return;
          }
          d.ops.shift();
          if (lose) say(`${d.name} answer lost`);
          op.answer(lose ? { code: "unavailable" } : undefined);
        } catch (error) {
          d.ops.shift();
          op.answer(error);
        }
      };
      acts.push(finish(false), finish(false), finish(false), finish(false));
      if (op.applied && (!plain || mix.offline || mix.crash)) acts.push(finish(true));
    }
    for (const listener of d.listeners.filter((l) => l.alive)) {
      // The first answers come one query at a time; after that a change reaches both at once
      const live = listener.answered.size === 2;
      const folders = (["days", "data"] as const).filter(
        (f) => !listener.answered.has(f) || d.due(listener, f).length,
      );
      for (const group of live && folders.length ? [folders] : folders.map((f) => [f])) {
        acts.push(() => {
          say(`${d.name} hears ${group.flatMap((f) => d.due(listener, f)).join(" ") || group}`);
          d.deliver(listener, ...group);
        });
      }
    }
    if (!acts.length) return false;
    pick(acts)();
    await micro();
    if (d.dirty) d.commit();
    return true;
  }
  async function revive(d: Device) {
    if (!d.store.dead) return;
    say(`${d.name} crashes`);
    // What was already on the wire may still arrive
    if (d.ops[0] && !d.ops[0].applied && random() < 0.5) {
      try {
        d.ops[0].run();
      } catch {
        // refused
      }
    }
    d.engine.stop();
    d.ops.length = 0;
    await micro();
    d.boot();
  }

  for (let step = 0; step < 220; step++) {
    const d = pick(devices);
    const r = random();
    if (r < 0.28) edit(d);
    else if (r < 0.66) await network(d);
    else if (r < 0.8) await fire();
    else if (r < 0.84) {
      if (d.visible) await d.hide();
      else {
        d.show();
        d.roll(dayOf(d));
      }
    } else if (r < 0.88 && mix.offline) {
      d.connect(!d.online);
      say(`${d.name} online=${d.online}`);
    } else if (r < 0.92 && mix.midnight) {
      if (random() < 0.4) say(`midnight ${(trueDay = addDays(trueDay, 1))}`);
      d.roll(dayOf(d));
    } else if (r < 0.94 && mix.clock) {
      d.skew = d.skew ? 0 : pick([1, 3, 40, 400]);
      say(`${d.name} skew=${d.skew}`);
      d.roll(dayOf(d));
    } else if (r < 0.97 && mix.crash) {
      // Also: closed with a write on the server and its answer not yet in
      if (!plain && d.ops[0]?.applied) d.store.dead = true;
      else if (random() < 0.5) d.store.dead = true;
      else d.store.crashIn = 1 + Math.floor(random() * 3);
    } else if (!plain && r >= 0.97 && d.ops[0]?.applied) {
      say(`${d.name} is closed before the answer`);
      d.store.dead = true;
    }
    await micro();
    for (const other of devices) {
      if (other.dirty) other.commit();
      await revive(other);
    }
  }

  say("--- all back online");
  for (const d of devices) {
    d.skew = 0;
    d.online = true;
    d.visible = true;
    d.store.crashIn = null;
    d.roll(trueDay);
    d.engine.wake();
  }
  const problems: string[] = [];
  const written = server.written.length;
  for (let i = 0; i < 1500; i++) {
    if (server.written.length - written > 150) {
      problems.push("writing never stops");
      break;
    }
    let moved = false;
    for (const d of devices) if (await network(d)) moved = true;
    for (const d of devices) if (d.dirty) d.commit();
    if (!moved && !(await fire())) break;
  }

  for (const d of devices) {
    const diff = diffDocs(server.docs, toDocs(d.state));
    if (diff.length) problems.push(`${d.name} differs from the server: ${JSON.stringify(diff).slice(0, 300)}`);
    if (d.report?.syncStatus === "error") problems.push(`${d.name} stopped: ${d.report.syncMessage}`);
  }

  /* id -> every copy of that item on the server */
  const copies: Record<string, { doc: string; item: Record<string, unknown> }[]> = {};
  const collect = (doc: string, value: unknown) => {
    const items = (value as { items?: Docs } | undefined)?.items;
    for (const [id, item] of Object.entries(items ?? {})) {
      (copies[id] ??= []).push({ doc, item: item as Record<string, unknown> });
      collect(doc, (item as Docs[string]).milestones);
    }
  };
  for (const [name, doc] of Object.entries(server.docs)) Object.values(doc).forEach((v) => collect(name, v));

  for (const id of added) {
    const found = copies[id] ?? [];
    if (deleted.has(id)) {
      // Also when it was changed elsewhere meanwhile. One finished elsewhere stays in that day's record
      if (found.length && !ticked.has(id)) problems.push(`deleted item came back: ${id}`);
    } else if (!found.length) problems.push(`lost item: ${id}`);
    else if (found.length > 1) problems.push(`two copies: ${id} in ${found.map((f) => f.doc)}`);
    else if (ticked.has(id) && !unticked.has(id) && found[0].doc === "data/tasks") problems.push(`tick lost: ${id}`);
  }
  for (const [field, { by, value }] of Object.entries(changed)) {
    if (by.size !== 1) continue; // two devices changed it: either may win
    const [id, key] = field.split(".");
    const actual = field === "budget" ? server.docs["data/money"].budget : copies[id]?.[0]?.item[key];
    if (field !== "budget" && (deleted.has(id) || !copies[id])) continue;
    // Known and open (R4 Should 1): an untick beside another change to the same finished task
    if (unticked.has(id)) continue;
    if (actual !== value) problems.push(`lost change: ${field} is ${String(actual)}, not ${String(value)}`);
  }
  const inDays = (key: string) =>
    Object.values(server.docs).reduce((sum, doc) => sum + (typeof doc[key] === "number" ? doc[key] : 0), 0);
  const { level, xp } = server.docs["data/settings"] as { level: number; xp: number };
  const jars = server.docs["data/money"].jars as unknown as { items: Record<string, { saved: number }> };
  const totals = [inDays("waterGlasses"), inDays("steps") / 10, jars.items.j.saved / 5, (level * 100 + xp - 100) / 30];
  if (totals.some((n) => n !== taps)) problems.push(`totals (water, steps, jar, XP) are ${totals}, not ${taps}`);
  devices.forEach((d) => d.engine.stop());
  vi.unstubAllGlobals();
  return { problems, log };
}

const env = process.env;
const total = Number(env.SIM_SEEDS ?? 200);
const from = Number(env.SIM_FROM ?? 1);
const seeds = env.SEED ? [Number(env.SEED)] : Array.from({ length: total }, (_, i) => from + i);

it(
  `${seeds.length} random lives end equal, stop writing and lose nothing`,
  async () => {
    const failed: string[] = [];
    let runs = 0;
    for (const seed of seeds) {
      await new Promise((resolve) => setImmediate(resolve)); // let the test runner breathe
      // Each seed gets one mix; a single seed, or SIM_ALL, every mix
      const mixes = env.SIM_MIX
        ? [MIXES[Number(env.SIM_MIX)]]
        : env.SIM_ALL || env.SEED ? MIXES : [MIXES[seed % MIXES.length]];
      for (const mix of mixes) {
        runs += 1;
        const { problems, log } = await live(seed, mix);
        if (problems.length) failed.push(`seed ${seed} ${JSON.stringify(mix)}: ${problems[0]}`);
        if (env.SEED && problems.length) console.log([JSON.stringify(mix), ...log, ...problems].join("\n"));
      }
    }
    if (env.SIM_SEEDS) console.log(`${runs} runs, ${failed.length} failed`);
    expect(failed.slice(0, 20)).toEqual([]);
  },
  60 * 60 * 1000,
);

it("seeds that once lost a change to a ticked task stay fixed", async () => {
  // [seed, mix]: a task moved between days, or the open list's write went unanswered
  for (const [seed, mix] of [[1971, 3], [2063, 3], [3618, 2], [4023, 3], [4997, 1]]) {
    expect((await live(seed, MIXES[mix], true)).problems).toEqual([]);
  }
});
