/**
 * A signed-in user's copy on this device: the planner together with what has
 * been agreed with the server, as ONE stored value. Written apart, a full disk
 * or a crash between the writes left the two disagreeing, and the next sync
 * took the difference for edits made here.
 */
import { isDateKey } from "../dates";
import type { Mark } from "../lead";
import { loadState, readStickyCopy, saveState, saveStickyCopy, STORAGE_KEY, type Store } from "../persist";
import type { PlannerState } from "../types";
import { merge3, type Doc, type Docs } from "./merge";
import { stickyDoc, stickyFrom } from "./shape";

/** Newest server time seen from each query. They answer separately. */
export interface Cursor {
  days: number | null;
  data: number | null;
}
/** A document as sent, kept until the server is known to have it or not. */
export interface Note {
  seq: number;
  sent: Doc;
}
export interface Meta {
  /** The documents as the server last agreed to them. */
  base: Docs;
  cursor: Cursor;
  inFlight: Record<string, Note[]>;
  /** Random, one per browser and user. */
  device: string;
}

export const userKey = (uid: string) => `${STORAGE_KEY}:${uid}`;
/** The uid a storage key belongs to; null for the guest planner. */
export const ownerOf = (key: string) => (key === STORAGE_KEY ? null : key.slice(STORAGE_KEY.length + 1));

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const json = (raw: string | null): unknown => {
  try {
    return JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
};

/* What this tab holds for each copy; it goes to storage with the planner */
const held = new WeakMap<Store, Map<string, Meta>>();
const cacheOf = (store: Store) => {
  let cache = held.get(store);
  if (!cache) held.set(store, (cache = new Map()));
  return cache;
};
const newDevice = () => Math.random().toString(36).slice(2, 12);
const emptyMeta = (): Meta => ({
  base: {},
  cursor: { days: null, data: null },
  inFlight: {},
  device: newDevice(),
});

interface Record_ extends Meta {
  state: Record<string, unknown>;
}

function readRecord(store: Store, uid: string, raw = store.getItem(userKey(uid))): Record_ | null {
  const key = userKey(uid);
  if (raw === null) return null;
  const value = json(raw);
  if (isObj(value) && isObj(value.state) && isObj(value.base)) return value as unknown as Record_;
  if (isObj(value) && isDateKey(value.currentDate)) {
    // Test builds kept the planner, the base and one cursor apart
    const base = json(store.getItem(`${key}:base`));
    if (!isObj(base)) return null;
    const at = json(store.getItem(`${key}:cursor`));
    const cursor = typeof at === "number" ? at : null;
    return { ...emptyMeta(), state: value, base: base as Docs, cursor: { days: cursor, data: cursor } };
  }
  try {
    store.setItem(`${key}:corrupt`, raw);
  } catch {
    // nothing more can be done
  }
  return null;
}

/** True when there is a copy that can be synced without asking the server first. */
export const hasBase = (store: Store, uid: string) => readRecord(store, uid) !== null;

/** What has been agreed for this copy, as this tab holds it. */
export function metaOf(store: Store, uid: string): Meta {
  const cache = cacheOf(store);
  let meta = cache.get(uid);
  if (!meta) {
    const found = readRecord(store, uid);
    if (found) {
      const { base, cursor, inFlight, device } = found;
      meta = { base, cursor, inFlight, device };
    } else meta = emptyMeta();
    cache.set(uid, meta);
  }
  return meta;
}

/**
 * The Sticky list of a planner last saved by a Dayfold from before Sticky, which hears
 * of the list but does not keep it: as this version last saved it, with what the server
 * has told since. Taken for empty, it would be emptied everywhere.
 */
function stickyBeside(store: Store, key: string, now: Doc | undefined) {
  const kept = readStickyCopy(store, key);
  if (!kept) return now && stickyFrom(now);
  const was = (kept.base ?? {}) as Doc;
  return stickyFrom((merge3(was, stickyDoc(kept) ?? {}, now ?? was) ?? {}) as Doc);
}

type Kept = Pick<PlannerState, "prefs" | "extras">;

/**
 * The choices or the extras of a planner last saved by a Dayfold that does not know
 * them: what this window holds, with what the server has told since. Only what the
 * server last agreed would take back a change made here that has not been sent yet.
 */
function docBeside(name: "prefs" | "extras", found: Record_, was: Docs | undefined, here?: Kept) {
  if (found.state[name] !== undefined) return undefined;
  const now = found.base[`data/${name}`];
  const mine = here?.[name] as Doc | undefined;
  if (!mine) return now;
  const before = (was?.[`data/${name}`] ?? {}) as Doc;
  return (merge3(before, mine, now ?? before) ?? mine) as Doc;
}

/**
 * This user's copy, or null. Also takes over what is stored as agreed, so call
 * it only when its planner is the one about to go on screen. `raw` is the copy as
 * another window handed it over, which storage may not show yet. `here` is the
 * planner on screen in this window, when the copy was saved by another one.
 */
export function readUserCopy(
  store: Store,
  uid: string,
  todayKey: string,
  raw?: string | null,
  here?: Kept,
): PlannerState | null {
  const found = readRecord(store, uid, raw ?? undefined);
  if (!found) return null;
  const key = userKey(uid);
  // What this window had agreed, before the stored copy takes its place below
  const was = here && cacheOf(store).get(uid)?.base;
  const beside = found.state.sticky === undefined && stickyBeside(store, key, found.base["data/sticky"]);
  // An older Dayfold hears of the month's budget too, and saves without it
  const month = found.state.monthBudget ?? found.base["data/budget"]?.month;
  // The same for the choices and the extras
  const prefs = docBeside("prefs", found, was, here);
  const extras = docBeside("extras", found, was, here);
  const docs = { ...(prefs && { prefs }), ...(extras && { extras }) };
  const state = JSON.stringify({ ...docs, ...found.state, ...beside, ...(month !== undefined && { monthBudget: month }) });
  const loaded = loadState(
    { getItem: (k) => (k === key ? state : store.getItem(k)), setItem: (k, v) => store.setItem(k, v) },
    todayKey,
    key,
  );
  if (loaded.problem !== null && loaded.problem !== "repaired") return null;
  const { base, cursor, inFlight, device } = found;
  cacheOf(store).set(uid, { base, cursor, inFlight, device });
  return loaded.state;
}

/** The planner in a stored copy, without taking over what is agreed with the server. */
export function readUserPlanner(raw: string, todayKey: string): PlannerState | null {
  const value = json(raw);
  if (!isObj(value) || !isObj(value.state)) return null;
  const state = JSON.stringify(value.state);
  const key = userKey("");
  return loadState({ getItem: (k) => (k === key ? state : null), setItem() {} }, todayKey, key).state;
}

/** One stored value. The mark goes first, where `markOf` finds it without reading the rest. */
const whole = (state: PlannerState, meta: Meta, mark?: Mark) => ({ ...(mark && { mark }), state, ...meta });

/** A planner as it is stored, a guest's or a user's, to hand over to another window. */
export function recordOf(store: Store, key: string, state: PlannerState, mark: Mark): string {
  const uid = ownerOf(key);
  return JSON.stringify(uid ? whole(state, metaOf(store, uid), mark) : { mark, ...state });
}

function put(store: Store, uid: string, state: PlannerState, meta: Meta, mark?: Mark) {
  const key = userKey(uid);
  if (!saveState(store, whole(state, meta, mark) as never, key)) return false;
  saveStickyCopy(store, key, state, meta.base["data/sticky"]);
  const drop = (store as Partial<Storage>).removeItem?.bind(store);
  drop?.(`${key}:base`);
  drop?.(`${key}:cursor`);
  return true;
}

/**
 * Saves the planner with what has been agreed. False when storage refuses, and
 * when the copy is gone: signed out, perhaps in another tab, it stays gone.
 */
export function saveUserState(store: Store, uid: string, state: PlannerState, mark?: Mark): boolean {
  try {
    if (store.getItem(userKey(uid)) === null) return false;
    return put(store, uid, state, metaOf(store, uid), mark);
  } catch {
    return false;
  }
}

/** Starts, or replaces, the copy of a user. */
export function saveUserCopy(
  store: Store,
  uid: string,
  state: PlannerState,
  base: Docs,
  cursor: Cursor | null,
): boolean {
  const meta: Meta = { ...emptyMeta(), base, cursor: cursor ?? { days: null, data: null } };
  if (!put(store, uid, state, meta)) return false;
  cacheOf(store).set(uid, meta);
  return true;
}

export function removeUserData(store: Store & Pick<Storage, "removeItem" | "length" | "key">, uid: string) {
  const mine = userKey(uid);
  const keys: string[] = [];
  for (let i = 0; i < store.length; i += 1) {
    const key = store.key(i);
    if (key === mine || key?.startsWith(`${mine}:`) || key?.startsWith(`${mine}_`)) keys.push(key);
  }
  keys.forEach((key) => store.removeItem(key));
  cacheOf(store).delete(uid);
}
