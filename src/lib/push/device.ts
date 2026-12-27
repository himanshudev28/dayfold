/** This browser's push subscription, and the `pushDevices` documents of its user. Firebase is only loaded inside the calls. */
import type { Firestore } from "firebase/firestore";
import { wasSignedIn } from "../cloud/auth";
import { getCloud } from "../cloud/client";
import type { NudgeKind } from "../nudges";
import { getPrefs, KINDS, setChannel, type NotifyPrefs } from "../notify";
import type { PlannerState } from "../types";
import { buildReminders, localZone, planReminders, refreshDevice, type DeviceDoc } from "./reminders";

// Next.js only inlines NEXT_PUBLIC_ values that are written out in full
const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
export const pushConfigured = () => PUBLIC_KEY !== "";

const FOLDER = "pushDevices";
export const DEVICE_KEY = "dayfold_push_device";

/** An account has five places for devices: `<uid>_0` to `<uid>_4`. */
export const SLOTS = 5;

/** This device's place, and the address it was saved with. Set only while alerts are on here. */
export interface DeviceRecord {
  uid: string;
  id: string;
  endpoint: string;
}

const listeners = new Set<() => void>();
let kept: string | null = null; // for when storage is blocked

export function recordText(): string {
  try {
    return window.localStorage.getItem(DEVICE_KEY) ?? "";
  } catch {
    return kept ?? "";
  }
}

export function readRecord(text = recordText()): DeviceRecord | null {
  try {
    const raw = JSON.parse(text || "null");
    const { uid, id, endpoint } = raw ?? {};
    return [uid, id, endpoint].every((v) => typeof v === "string") ? { uid, id, endpoint } : null;
  } catch {
    return null;
  }
}

function saveRecord(record: DeviceRecord | null) {
  kept = record && JSON.stringify(record);
  try {
    if (kept) window.localStorage.setItem(DEVICE_KEY, kept);
    else window.localStorage.removeItem(DEVICE_KEY);
  } catch {
    // storage is blocked: it lasts until the page closes
  }
  listeners.forEach((listener) => listener());
}

export function watchRecord(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

// Turning on, turning off and refreshing never overlap
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work, work);
  last = next.catch(() => {});
  return next;
}

/** The kinds the phone switches allow, whatever the main switch says. */
export const phoneKinds = (prefs: NotifyPrefs): NudgeKind[] => KINDS.filter((k) => !prefs.phone.off.includes(k));

/** The base64url text as the bytes older browsers want. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** An address is only used again when `known` says it is this account's; it may be someone else's, or dead. */
async function subscribe(known: (endpoint: string) => boolean): Promise<PushSubscription> {
  // `ready` alone would wait for ever where no worker is registered
  const { pushManager } = await withTimeout(navigator.serviceWorker.ready, 10_000);
  const old = await pushManager.getSubscription();
  if (old && !known(old.endpoint) && !(await old.unsubscribe())) throw new Error("still subscribed");
  const make = () => pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) });
  try {
    return await make();
  } catch (error) {
    // One made with an earlier key of this site is in the way
    const other = await pushManager.getSubscription();
    if (!other || !(await other.unsubscribe())) throw error;
    return make();
  }
}

/** Resolves when nothing can arrive here any more. */
async function unsubscribe(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (subscription && !(await subscription.unsubscribe())) throw new Error("still subscribed");
}

/** Closes the alerts still on screen, so the next person here cannot read them. Never rejects. */
async function closeShown(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    for (const alert of (await registration?.getNotifications?.()) ?? []) alert.close();
  } catch {
    // they stay until somebody dismisses them
  }
}

type Sdk = typeof import("firebase/firestore");
interface Cloud {
  db: Firestore;
  fs: Sdk;
}
async function open(): Promise<Cloud> {
  const [{ db }, fs] = await Promise.all([getCloud(), import("firebase/firestore")]);
  return { db, fs };
}

type Slot = { id: string; data: DeviceDoc };
async function listSlots({ db, fs }: Cloud, uid: string): Promise<Slot[]> {
  const found = await fs.getDocsFromServer(fs.query(fs.collection(db, FOLDER), fs.where("uid", "==", uid)));
  return found.docs.map((d) => ({ id: d.id, data: d.data() as DeviceDoc }));
}

/**
 * Changes one place, unless another device has it by now: `seen` is what it held.
 * `make` returns what to write, null for nothing, or "delete". Always a
 * transaction: a plain write made offline would wait and land much later.
 */
const change = (
  { db, fs }: Cloud,
  id: string,
  seen: { endpoint: string } | undefined,
  make: (current: DeviceDoc | undefined) => DeviceDoc | null | "delete",
) =>
  fs.runTransaction(db, async (t) => {
    const ref = fs.doc(db, FOLDER, id);
    const current = (await t.get(ref)).data() as DeviceDoc | undefined;
    if (current?.endpoint !== seen?.endpoint) return false;
    const next = make(current);
    if (next === "delete") t.delete(ref);
    else if (next) t.set(ref, next);
    return true;
  });

/** Work that was given up on may still be running, and must not write what is old by then. */
function inTime(deadline: number) {
  if (Date.now() >= deadline) throw new Error("too late");
}

/** Its own place, else a free one, else the one longest without a change. */
export function pickSlot(uid: string, slots: Slot[], own: (slot: Slot) => boolean): string {
  const ids = Array.from({ length: SLOTS }, (_, n) => `${uid}_${n}`);
  const mine = slots.find((slot) => ids.includes(slot.id) && own(slot));
  const free = ids.find((id) => !slots.some((slot) => slot.id === id));
  const oldest = slots.filter((slot) => ids.includes(slot.id)).sort((a, b) => a.data.updatedAt - b.data.updatedAt)[0];
  return mine?.id ?? free ?? oldest.id;
}

/** Subscribes this browser and saves its document. `state` is null while the account's planner is not on screen yet. */
async function register(
  cloud: Cloud,
  uid: string,
  slots: Slot[],
  state: PlannerState | null,
  kinds: NudgeKind[],
  deadline = Infinity,
) {
  const before = readRecord();
  const record = before?.uid === uid ? before : null;
  const subscription = await subscribe(
    (endpoint) => (!before || record !== null) && slots.some((slot) => slot.data.endpoint === endpoint),
  );
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error("incomplete subscription");

  const now = Date.now();
  const items = state ? buildReminders(state, now, kinds) : [];
  const doc: DeviceDoc = {
    uid, endpoint, p256dh: keys.p256dh, auth: keys.auth, kinds, zone: localZone(), items, nextAt: items[0]?.at ?? null, updatedAt: now,
  };
  // With a new address it keeps its place, if that still holds the old one
  const id = pickSlot(uid, slots, (slot) =>
    slot.data.endpoint === endpoint || (slot.id === record?.id && slot.data.endpoint === record.endpoint));
  const saved = await change(cloud, id, slots.find((slot) => slot.id === id)?.data, () => {
    inTime(deadline);
    return doc;
  });
  if (!saved) throw new Error("the place was just taken");
  saveRecord({ uid, id, endpoint });
}

/** Turns alerts on here. Permission has been given already. */
export const addThisDevice = (uid: string, state: PlannerState | null, prefs: NotifyPrefs) =>
  inTurn(async () => {
    const start = async () => {
      const cloud = await open();
      await register(cloud, uid, await listSlots(cloud, uid), state, phoneKinds(prefs));
    };
    const work = start();
    try {
      await withTimeout(work, 60_000); // a browser's first subscription can take half a minute
    } catch (error) {
      // Nothing half on, also when it finishes after we stopped waiting
      void work.then(removeThisDevice, () => {});
      await unsubscribe().catch(() => {});
      saveRecord(null);
      throw error;
    }
    setChannel("phone", true);
  });

function forget() {
  saveRecord(null);
  setChannel("phone", false);
}

/**
 * Turns alerts off here. Call it before signing out: the document can only be
 * deleted by its owner. Never rejects; false means alerts may still arrive.
 */
export function removeThisDevice(): Promise<boolean> {
  const ok = (step: Promise<unknown>) => withTimeout(step, 6_000).then(() => true, () => false);
  // At once, even when a check is still running: from here on the old address is dead
  const first = ok(unsubscribe());
  void first.then(closeShown); // nothing waits for it
  const work = inTurn(async () => {
    await first;
    const record = readRecord();
    const remove = async (mine: DeviceRecord) => change(await open(), mine.id, mine, () => "delete");
    // Either is enough: a dead address is cleaned up by the sender. A guest never loads Firebase
    const done = await Promise.all([ok(unsubscribe()), record && wasSignedIn() && navigator.onLine ? ok(remove(record)) : false]);
    if (!done.includes(true)) return false;
    if (record) forget();
    return true;
  });
  return withTimeout(work, 10_000).catch(() => false);
}

/** Everything a list can be made of; the same text means no list can have changed. */
export const planText = (state: PlannerState, prefs: NotifyPrefs, now: number) =>
  JSON.stringify([prefs.phone, planReminders(state, now).map((r) => [r.id, r.at, r.title, r.body])]);

const CHECK_LIMIT = 30_000;

/** Brings the lists of all this user's devices up to date, writing only those that changed. */
export const syncDevices = (uid: string, state: PlannerState) =>
  inTurn(() => withTimeout(refreshAll(uid, state, Date.now() + CHECK_LIMIT), CHECK_LIMIT));

async function refreshAll(uid: string, state: PlannerState, deadline: number) {
  const cloud = await open();
  const slots = await listSlots(cloud, uid);
  const record = readRecord();
  const mine = record?.uid === uid ? record : null;
  // This device's switches and zone are known here, as they are now; another's are in its own document
  const refresh = (doc: DeviceDoc) => {
    if (doc.endpoint !== mine?.endpoint) {
      try {
        return refreshDevice(doc, state, Date.now());
      } catch {
        return null; // a zone this browser does not know
      }
    }
    const kinds = getPrefs().phone.on ? phoneKinds(getPrefs()) : [];
    return refreshDevice(doc, state, Date.now(), { kinds, zone: localZone() });
  };

  for (const { id, data } of slots) {
    if (!refresh(data)) continue;
    // Read again inside: the sender or another device may have changed it just now
    await change(cloud, id, data, (current) => {
      inTime(deadline);
      return refresh(current!);
    });
  }
  inTime(deadline);

  if (!mine || !getPrefs().phone.on || Notification.permission !== "granted") return;
  const slot = slots.find((s) => s.id === mine.id);
  if (slot ? slot.data.endpoint !== mine.endpoint : slots.length >= SLOTS) {
    // Another device has this one's place. Say so here, rather than "on" with nothing arriving
    await unsubscribe().catch(() => {});
    forget();
    return;
  }
  // The browser may have replaced or dropped the subscription, or the sender found it dead
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return;
  const subscription = await registration.pushManager.getSubscription();
  // Nothing arrives at one made with an earlier key of this site. Older browsers do not tell the key
  const key = subscription?.options?.applicationServerKey;
  const sameKey = !key || String(new Uint8Array(key)) === String(keyBytes(PUBLIC_KEY));
  if (slot && sameKey && subscription?.endpoint === mine.endpoint) return;
  await register(cloud, uid, slots, state, phoneKinds(getPrefs()), deadline);
}

const OPEN_WAIT = 8_000; // edits made elsewhere arrive first
const EDIT_WAIT = 60_000;
const LEAVE_LIMIT = 30_000;
const MAX_TRIES = 3;

/**
 * When to check the lists: shortly after the app is opened, and a minute after
 * the last edit, or at once when the app is left with an edit waiting. All wait
 * until `ready`: the planner has been synced since the app was opened. `run`
 * answers false when it failed.
 */
export function createTimer(run: () => Promise<boolean>) {
  let ready = false;
  let openAt = Infinity;
  let editAt = Infinity;
  let left: number | null = null;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const plan = () => {
    clearTimeout(timer);
    const next = Math.min(openAt, editAt);
    if (ready && next < Infinity && tries < MAX_TRIES) timer = setTimeout(fire, Math.max(0, next - Date.now()));
  };
  const fire = async () => {
    // Nothing is synced while the app is away, so later the planner here may be old. The next opening does it
    if (left !== null && Date.now() - left > LEAVE_LIMIT) return;
    if (openAt <= Date.now()) openAt = Infinity;
    if (editAt <= Date.now()) editAt = Infinity;
    plan();
    if (await run()) {
      tries = 0;
    } else {
      tries += 1;
      editAt = Math.min(editAt, Date.now() + EDIT_WAIT);
    }
    plan();
  };
  return {
    /** Not ready again until the caller says so. */
    opened() {
      left = null;
      ready = false;
      tries = 0;
      openAt = Date.now() + OPEN_WAIT;
      if (editAt < Infinity) editAt = openAt;
      plan();
    },
    edited() {
      left = null;
      tries = 0;
      editAt = Date.now() + EDIT_WAIT;
      plan();
    },
    /** Harmless to call twice, or with no edit waiting. */
    hidden() {
      left ??= Date.now();
      openAt = Infinity;
      if (editAt < Infinity) editAt = Date.now();
      plan();
      // Not through the timer: a phone may freeze the page before it fires
      if (ready && editAt < Infinity) void fire();
    },
    setReady(value: boolean) {
      if (value === ready) return;
      ready = value;
      plan();
    },
    stop() {
      ready = false;
      clearTimeout(timer);
    },
  };
}
