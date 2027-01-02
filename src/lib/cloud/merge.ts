/**
 * Three-way merge over plain JSON documents. Lists of things with ids are
 * "collections" ({ items: { id: item }, order: [] }), so two devices changing
 * different items never collide. Pure: no Firebase, no storage.
 */
import { addDays, diffDays } from "../dates";
import { mergeFocusByTask, mergePagesRead } from "../extras";
import type { Run } from "../types";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Doc = { [key: string]: Json };
export type Docs = Record<string, Doc>;
export type Collection = { items: Doc; order: string[] };

/** One write inside a document; `value` undefined removes the field. */
export interface Change {
  path: string[];
  value: Json | undefined;
}
export interface DocChange {
  doc: string;
  changes: Change[];
}

const isMap = (v: unknown): v is Doc => typeof v === "object" && v !== null && !Array.isArray(v);
export const isCollection = (v: unknown): v is Collection & Doc =>
  isMap(v) && isMap(v.items) && Array.isArray(v.order) && Object.keys(v).length === 2;

/* Empty maps and collections count as absent */
function empty(v: Json | undefined): boolean {
  if (v === undefined) return true;
  if (!isMap(v)) return false;
  if (isCollection(v)) return Object.keys(v.items).length === 0;
  for (const k in v) if (!empty(v[k])) return false;
  return true;
}

export function equal(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  const gone = empty(a);
  if (gone || empty(b)) return gone && empty(b);
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((x, i) => equal(x, b[i]));
  }
  if (!isMap(a) || !isMap(b)) return false;
  for (const k in a) if (!equal(a[k], b[k])) return false;
  for (const k in b) if (!(k in a) && !empty(b[k])) return false;
  return true;
}

/**
 * `primary`, with the ids only `secondary` has placed after the same neighbour
 * they follow there (so something added at the top stays at the top).
 */
export function weave(primary: string[], secondary: string[]): string[] {
  const out = [...primary];
  const known = new Set(primary);
  secondary.forEach((id, i) => {
    if (out.includes(id)) return;
    let at = 0;
    // Added at the end over there: it goes at the end here too
    if (i > 0 && !secondary.slice(i + 1).some((later) => known.has(later))) at = out.length;
    for (let j = i - 1; j >= 0 && at === 0; j -= 1) {
      const found = out.indexOf(secondary[j]);
      if (found >= 0) {
        at = found + 1;
        break;
      }
    }
    out.splice(at, 0, id);
  });
  return out;
}

function mergeCollection(base: Collection, local: Collection, server: Collection, key: string): Doc {
  const items: Doc = {};
  for (const id of new Set([...Object.keys(local.items), ...Object.keys(server.items)])) {
    const b = base.items[id];
    const l = local.items[id];
    const s = server.items[id];
    let value: Json | undefined;
    if (equal(l, b)) value = s;
    else if (equal(s, b)) value = l;
    // Deleted there and changed here: deleted. A task may only have moved, see dropDeleted
    else if (s === undefined) value = b === undefined || key === "tasks" ? l : undefined;
    else if (l === undefined) value = undefined;
    else value = merge3(b, l, s);
    if (value !== undefined) items[id] = value;
  }
  // The server's order wins, unless only this device reordered
  const moved = (order: string[]) => {
    const shared = base.order.filter((id) => order.includes(id));
    return order.filter((id) => shared.includes(id)).join("\n") !== shared.join("\n");
  };
  const order =
    !moved(server.order) && moved(local.order)
      ? weave(local.order, server.order)
      : weave(server.order, local.order);
  const present = order.filter((id) => id in items);
  return { items, order: weave(present, Object.keys(items).sort()) };
}

/* Numbers that are only added to or taken from: what each device added counts.
   A day leaves those at 0 out of its document, and may cap them */
const DAY_TOTALS = new Map([
  ["waterGlasses", 12],
  ...["steps", "focusSessions", "focusMinutes", "flowers"].map((key) => [key, Infinity] as const),
]);
const TOTALS = new Set(["saved", "helpedCount", "spanishXp"]);

function mergeTotal(base: number | undefined, local: number, server: number) {
  if (base === undefined) return Math.max(local, server); // nothing in common to count from
  // Whole paise, so sums like 0.1 + 0.2 never reach the screen
  return Math.max(0, Math.round((server + local - base) * 100) / 100);
}

/** Every 100 XP is a level, so the two are one number. */
const points = ({ level, xp }: Doc) =>
  typeof level === "number" && typeof xp === "number" ? level * 100 + xp : undefined;

const isRun = (v: Json | undefined): v is Doc & Run =>
  isMap(v) && typeof v.n === "number" && typeof v.on === "string";

/**
 * A streak that went on in two places. A device that had not heard of the last
 * day starts again at 1, so the run that ends later is counted on from the
 * other, unless a day neither has lies between them.
 */
function mergeRun(a: Run, b: Run): Doc {
  const [first, last] = a.on < b.on ? [a, b] : [b, a];
  const joined = first.on >= addDays(last.on, -last.n) ? first.n + diffDays(first.on, last.on) : 0;
  return { n: Math.max(last.n, joined), on: last.on };
}

/**
 * A family member's helps in a week: the count belongs to the week beside it, so
 * the two are taken together. The later week wins; within one week what each
 * device added counts, from nothing if the agreed copy was of an earlier week.
 */
function mergeWeek(base: Doc, local: Doc, server: Doc): Doc | undefined {
  const [l, s] = [local.weekStart, server.weekStart];
  if (typeof l !== "string" || typeof s !== "string") return undefined;
  if (l !== s) {
    const { weekStart, weekHelped } = l > s ? local : server;
    return weekHelped === undefined ? { weekStart } : { weekStart, weekHelped };
  }
  const [mine, theirs] = [local.weekHelped, server.weekHelped];
  if (typeof mine !== "number" || typeof theirs !== "number") return undefined;
  const was = base.weekStart === l && typeof base.weekHelped === "number" ? base.weekHelped : 0;
  return { weekStart: l, weekHelped: mergeTotal(was, mine, theirs) };
}

/**
 * Where this device changed something it keeps its value; otherwise the server's
 * is taken. `key` is the name of the field the three are in.
 */
export function merge3(
  base: Json | undefined,
  local: Json | undefined,
  server: Json | undefined,
  key = "",
): Json | undefined {
  if (equal(local, base)) return server;
  if (equal(server, base)) return local;
  // An older window fills a weekly review's missing lines with "": nobody typed that
  if (local === "" && base === undefined && (key === "highlight" || key === "nextFocus")) return server;
  const all = [base, local, server].filter((v) => v !== undefined);
  if (all.every((v) => typeof v === "number")) {
    const [b, l, s] = [base, local, server] as (number | undefined)[];
    const most = DAY_TOTALS.get(key);
    if (most !== undefined) return Math.min(most, mergeTotal(b ?? 0, l ?? 0, s ?? 0)) || undefined;
    if (TOTALS.has(key) && l !== undefined && s !== undefined) return mergeTotal(b, l, s);
  }
  // In data/extras, by date: equal amounts added on two devices are still two additions
  if (key === "pagesRead") return mergePagesRead(base, local, server);
  if (key === "focusByTask") return mergeFocusByTask(base, local, server);
  // Two equal documents can still hold two additions to one total
  if (equal(local, server) && !isMap(local)) return local;
  if (all.some(isCollection) && all.every(isMap)) {
    const as = (v: Json | undefined) => (isCollection(v) ? v : { items: {}, order: [] });
    return mergeCollection(as(base), as(local), as(server), key);
  }
  if ((key === "run" || key === "gratitudeRun") && isRun(local) && isRun(server)) return mergeRun(local, server);
  if (all.every(isMap)) {
    const b = (base ?? {}) as Doc;
    const l = (local ?? {}) as Doc;
    const s = (server ?? {}) as Doc;
    const out: Doc = {};
    for (const name of new Set([...Object.keys(l), ...Object.keys(s)])) {
      const value = merge3(b[name], l[name], s[name], name);
      if (value !== undefined) out[name] = value;
    }
    Object.assign(out, mergeWeek(b, l, s));
    const [mine, theirs] = [points(l), points(s)];
    if (mine !== undefined && theirs !== undefined) {
      // Never below the start of level 1
      const total = Math.max(100, mergeTotal(points(b), mine, theirs));
      Object.assign(out, { level: Math.floor(total / 100), xp: total % 100 });
    }
    // A jar is full at its target
    if (typeof out.saved === "number" && typeof out.target === "number") out.saved = Math.min(out.target, out.saved);
    return out;
  }
  // Three good things: each line on its own. A day without any has none stored
  if (key === "gratitude") {
    const line = (v: Json | undefined, i: number) => (Array.isArray(v) ? (v[i] ?? "") : "");
    const length = Math.max(...all.map((v) => (Array.isArray(v) ? v.length : 0)));
    const out = Array.from({ length }, (_, i) =>
      line(local, i) === line(base, i) ? line(server, i) : line(local, i),
    );
    return out.some((x) => String(x).trim()) ? out : undefined;
  }
  // Exercise sets: each tick on its own
  if (
    Array.isArray(local) &&
    Array.isArray(server) &&
    local.length === server.length &&
    [...local, ...server].every((x) => typeof x === "boolean")
  ) {
    const b = Array.isArray(base) ? base : [];
    return local.map((x, i) => (x === (b[i] ?? false) ? server[i] : x));
  }
  return local;
}

/**
 * Ticking a task moves it from the open list into its day. Edits made to the
 * open copy on the other side, or to a copy finished on another day, are
 * gathered field by field into the first finished copy, and the others go, so
 * they are never sent back.
 */
function gatherFinished(base: Docs, out: Docs, incoming: Docs) {
  const before = base["data/tasks"]?.tasks;
  const open = out["data/tasks"]?.tasks;
  // Ticked here, the open copy is already gone from `out`: the server's may carry an edit
  const theirs = incoming["data/tasks"]?.tasks;
  const copies = new Map<string, string[]>();
  for (const name of Object.keys(out).sort()) {
    const done = out[name].tasks;
    if (!name.startsWith("days/") || !isCollection(done)) continue;
    for (const id of Object.keys(done.items)) copies.set(id, [...(copies.get(id) ?? []), name]);
  }
  const without = (name: string, gone: string) => {
    const list = out[name].tasks as Collection;
    const items = { ...list.items };
    delete items[gone];
    out[name] = { ...out[name], tasks: { items, order: list.order.filter((id) => id !== gone) } };
  };
  const itemIn = (doc: Doc | undefined, id: string) =>
    isCollection(doc?.tasks) ? (doc.tasks.items[id] as Doc | undefined) : undefined;

  for (const [id, [first, ...later]] of copies) {
    const still = isCollection(open) ? open.items[id] : undefined;
    const now = still ?? (isCollection(theirs) ? theirs.items[id] : undefined);
    // A later copy removed here before the server's changes to it were seen still counts
    const dropped = Object.keys(incoming).filter(
      (n) => n.startsWith("days/") && n !== first && !later.includes(n) && itemIn(incoming[n], id),
    );
    if (!later.length && !dropped.length && !isMap(now)) continue;
    const was = isCollection(before) ? (before.items[id] as Doc | undefined) : undefined;
    let item = itemIn(out[first], id)!;
    for (const name of [...later, ...dropped]) {
      const other = (later.includes(name) ? itemIn(out[name], id) : itemIn(incoming[name], id))!;
      // What the two started from: that day as agreed, or else the open copy,
      // or else the copy agreed for whichever day held it before it moved
      const from =
        itemIn(base[name], id) ?? was ?? itemIn(base[first], id) ??
        Object.values(base).map((doc) => itemIn(doc, id)).find((found) => found !== undefined);
      item = from === undefined ? { ...other, ...item } : (merge3(from, item, other) as Doc);
      if (later.includes(name)) without(name, id);
    }
    // Without a common start, the open copy is taken to be the newer edit
    if (isMap(now)) item = was === undefined ? { ...item, ...now } : (merge3(was, now, item) as Doc);
    const list = out[first].tasks as Collection;
    out[first] = { ...out[first], tasks: { items: { ...list.items, [id]: { ...item, done: true } }, order: list.order } };
    if (still !== undefined) without("data/tasks", id);
  }
}

/**
 * A task changed here that is gone from the server's list. If no list has it any
 * more it was deleted; if another has it, it was ticked or put back over there.
 */
function dropDeleted(base: Docs, out: Docs, incoming: Docs, known: Docs) {
  const has = (doc: Doc | undefined, id: string) => isCollection(doc?.tasks) && id in doc.tasks.items;
  for (const name of Object.keys(incoming)) {
    const list = out[name].tasks;
    if (!isCollection(list)) continue;
    const gone = Object.keys(list.items).filter(
      (id) =>
        has(base[name], id) && !has(incoming[name], id) &&
        ![incoming, out, known].some((docs) => Object.keys(docs).some((other) => other !== name && has(docs[other], id))),
    );
    if (!gone.length) continue;
    const items = Object.fromEntries(Object.entries(list.items).filter(([id]) => !gone.includes(id)));
    out[name] = { ...out[name], tasks: { items, order: list.order.filter((id) => !gone.includes(id)) } };
  }
}

/**
 * `base` of a day, completed for tasks both sides have finished since: what they
 * started from is the open copy, or the copy agreed for another day, so each
 * side's edits to it are still edits.
 */
function ancestors(base: Docs, name: string, local: Doc | undefined, server: Doc): Doc {
  const before = base[name] ?? {};
  const mine = local?.tasks;
  const theirs = server.tasks;
  if (!name.startsWith("days/") || !isCollection(mine) || !isCollection(theirs)) return before;
  const done = isCollection(before.tasks) ? before.tasks : { items: {} as Doc, order: [] as string[] };
  const items: Doc = {};
  for (const id of theirs.order) {
    if (done.items[id] || !mine.items[id]) continue;
    for (const doc of [base["data/tasks"], ...Object.values(base)]) {
      const found = isCollection(doc?.tasks) ? doc.tasks.items[id] : undefined;
      if (!isMap(found)) continue;
      items[id] = { ...found, done: true };
      break;
    }
  }
  const found = Object.keys(items);
  if (!found.length) return before;
  return { ...before, tasks: { items: { ...done.items, ...items }, order: [...done.order, ...found] } };
}

/**
 * Folds documents received from the server into this device's documents. `known`
 * is everything this device has, when `local` is only the part being sent.
 */
export function mergeDocs(base: Docs, local: Docs, incoming: Docs, known = local): Docs {
  const out: Docs = { ...local };
  for (const [name, server] of Object.entries(incoming)) {
    out[name] = (merge3(ancestors(base, name, local[name], server), local[name] ?? {}, server) ?? {}) as Doc;
  }
  // No more focus sessions in a day than were planned
  const planned = (out["data/settings"] ?? known["data/settings"])?.focusSessionsTotal;
  for (const name of Object.keys(incoming)) {
    const done = out[name].focusSessions;
    if (typeof done === "number" && typeof planned === "number" && done > planned) {
      out[name] = { ...out[name], focusSessions: planned };
    }
  }
  dropDeleted(base, out, incoming, known);
  gatherFinished(base, out, incoming);
  return out;
}

function walk(from: Json | undefined, to: Json | undefined, path: string[], out: Change[]) {
  if (equal(from, to)) return;
  const sides = [from, to].filter((v) => v !== undefined);
  if (sides.every(isMap) && sides.some(isCollection)) {
    const a = isCollection(from) ? from : { items: {} as Doc, order: [] as string[] };
    const b = isCollection(to) ? to : { items: {} as Doc, order: [] as string[] };
    // Items are written whole, so a half item can never appear
    for (const id of new Set([...Object.keys(a.items), ...Object.keys(b.items)])) {
      if (!equal(a.items[id], b.items[id])) out.push({ path: [...path, "items", id], value: b.items[id] });
    }
    if (!equal(a.order, b.order)) out.push({ path: [...path, "order"], value: b.order });
    return;
  }
  if (sides.every(isMap)) {
    const a = (from ?? {}) as Doc;
    const b = (to ?? {}) as Doc;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[key], b[key], [...path, key], out);
    return;
  }
  out.push({ path, value: to });
}

/** The writes that turn `base` into `local`: this is what is still waiting to be saved. */
export function diffDocs(base: Docs, local: Docs): DocChange[] {
  const out: DocChange[] = [];
  for (const doc of new Set([...Object.keys(base), ...Object.keys(local)])) {
    const changes: Change[] = [];
    walk(base[doc] ?? {}, local[doc] ?? {}, [], changes);
    if (changes.length) out.push({ doc, changes });
  }
  return out;
}

export const countChanges = (diff: DocChange[]) => diff.reduce((s, d) => s + d.changes.length, 0);

/** `base` after the server has accepted `diff`. */
export function applyChanges(base: Docs, diff: DocChange[]): Docs {
  const out: Docs = structuredClone(base);
  for (const { doc, changes } of diff) {
    const target = (out[doc] ??= {});
    for (const { path, value } of changes) {
      let node = target;
      for (const key of path.slice(0, -1)) {
        if (!isMap(node[key])) node[key] = {};
        node = node[key] as Doc;
      }
      const last = path[path.length - 1];
      if (value === undefined) delete node[last];
      else node[last] = structuredClone(value);
    }
  }
  return out;
}
