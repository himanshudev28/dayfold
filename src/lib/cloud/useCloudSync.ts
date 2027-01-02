/** Who is signed in, which planner is on screen, and the sync engine for it. */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { toKey } from "../dates";
import { settle } from "../day";
import { inTurn, type Lead } from "../lead";
import { loadState, STORAGE_KEY } from "../persist";
import type { PlannerState } from "../types";
import {
  firstName,
  NAME_KEY,
  rememberedName,
  saveUserName,
  signInWithGoogle,
  signOutUser,
  wasSignedIn,
  watchUser,
  type CloudUser,
} from "./auth";
import { getCloud } from "./client";
import { countChanges, diffDocs } from "./merge";
import { createRemote } from "./remote";
import { isUntouchedDemo, toDocs } from "./shape";
import {
  createSync,
  firstCopy,
  firstPlanner,
  hasBase,
  metaOf,
  openAccount,
  ownerOf,
  readUserCopy,
  removeUserData,
  userKey,
  type Remote,
  type SyncReport,
  type Turn,
} from "./sync";
import { createUsage } from "./usage";
import { prefsOf } from "../planner-docs";
import { removeThisDevice } from "../push/device";

const LAST_UID_KEY = "dayfold_last_uid";
const USAGE_KEY = "dayfold_cloud_usage";
const todaysUsage = () => createUsage(window.localStorage, USAGE_KEY, () => toKey(new Date()));
/** Waits between attempts to open an account: doubled each time, up to the last. */
const FIRST_WAIT = 60 * 1000;
const MAX_WAIT = 15 * 60 * 1000;
/** As in auth.ts: someone was signed in here. */
const HINT_KEY = "dayfold_signed_in";
const turnOf = (uid: string): Turn => (work) => inTurn(`dayfold-open:${uid}`, work);
const OFF: SyncReport = { syncStatus: "off", syncMessage: null, lastSyncedAt: null, pendingCount: 0 };

/** The signed-in copy to show straight away on reload, before Firebase has loaded. */
export function cachedUserPlanner(store: Storage, todayKey: string) {
  if (!wasSignedIn()) return null;
  const uid = store.getItem(LAST_UID_KEY);
  if (!uid || !hasBase(store, uid)) return null;
  const state = readUserCopy(store, uid, todayKey);
  return state && { key: userKey(uid), uid, state };
}

/** Journal text not saved yet comes along with the planner. */
function bringDrafts(store: Storage, uid: string) {
  try {
    for (const name of ["entry", "good"]) {
      const text = store.getItem(`${STORAGE_KEY}_draft_${name}`);
      if (text === null) continue;
      store.setItem(`${userKey(uid)}_draft_${name}`, text);
      store.removeItem(`${STORAGE_KEY}_draft_${name}`);
    }
  } catch {
    // storage is full: the text stays with the guest planner
  }
}

/** The lead of the planner on screen, as sync needs it. */
export interface Seat extends Pick<Lead, "holds" | "take" | "write" | "sending" | "settling"> {
  /** Lets go of the planner on screen, before another one is shown. */
  leave(): void;
  /** Starts on the planner now on screen. */
  sit(): void;
  /** Called by the store when this window gets or loses the lead. */
  onLead: () => void;
  onLost: () => void;
}

interface Options {
  hydrated: boolean;
  state: PlannerState;
  stateRef: RefObject<PlannerState>;
  setState: (next: PlannerState) => void;
  /** The storage key of the planner on screen. */
  keyRef: RefObject<string>;
  /** False when the guest planner must not be overwritten. */
  canSave: RefObject<boolean>;
  /** The pending write of the planner on screen. */
  writer: { flush: () => void; cancel: () => void };
  /** Closes anything that refers to the planner being swapped out. */
  onSwap: () => void;
  notify: (title: string, subtitle: string) => void;
  /** Left out, this window leads. */
  seat?: Seat;
}

export function useCloudSync(options: Options) {
  const { hydrated, state, stateRef, setState, keyRef, canSave, writer, onSwap, notify, seat } = options;
  const [account, setAccount] = useState<CloudUser | null>(null);
  /** From the last visit, until Firebase says who is signed in. */
  const [remembered, setRemembered] = useState("");
  const [report, setReportState] = useState<SyncReport>(OFF);
  const [firstSignIn, setFirstSignIn] = useState<{ hasGuestChanges: boolean } | null>(null);

  const accountRef = useRef<CloudUser | null>(null);
  const engine = useRef<ReturnType<typeof createSync> | null>(null);
  /** What to sync the planner on screen with. Only the leading window does. */
  const source = useRef<{ uid: string; remote: Remote } | null>(null);
  const remoteRef = useRef<Remote | null>(null);
  const unwatch = useRef<Promise<() => void> | null>(null);
  const opening = useRef<string | null>(null);
  const awaitingChoice = useRef(false);
  const choosing = useRef(false);
  const signingOut = useRef(false);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wait = useRef(FIRST_WAIT);
  /** The account was read, all of it, and could not be opened. */
  const unreadable = useRef(false);

  const setReport = useCallback((next: SyncReport) => {
    setReportState((old) =>
      (Object.keys(next) as (keyof SyncReport)[]).every((k) => old[k] === next[k]) ? old : next,
    );
  }, []);

  const show = useCallback(
    (key: string, next: PlannerState) => {
      writer.flush(); // the planner being left, under its own key
      seat?.leave();
      keyRef.current = key;
      onSwap();
      setState(settle(next, new Date(), toKey));
      seat?.sit();
    },
    [keyRef, onSwap, seat, setState, writer],
  );

  /** Forgets the attempts to open an account that failed. */
  const stopRetrying = useCallback(() => {
    if (retry.current) clearTimeout(retry.current);
    retry.current = null;
    wait.current = FIRST_WAIT;
    unreadable.current = false;
  }, []);

  const stopEngine = useCallback(() => {
    engine.current?.stop();
    engine.current = null;
  }, []);

  /** A window without the lead tells from storage how far the one that has it is. */
  const reportStored = useCallback(() => {
    const uid = source.current?.uid;
    if (!uid || engine.current || keyRef.current !== userKey(uid)) return;
    const count = countChanges(diffDocs(metaOf(window.localStorage, uid).base, toDocs(stateRef.current)));
    setReport({ ...OFF, syncStatus: !navigator.onLine ? "offline" : count ? "saving" : "saved", pendingCount: count });
  }, [keyRef, setReport, stateRef]);

  const startEngine = useCallback(() => {
    stopEngine();
    const { uid, remote } = source.current ?? {};
    if (!uid || !remote || keyRef.current !== userKey(uid)) return;
    if (seat && !seat.holds()) return reportStored();
    // Signed out in another window, which took the copy away: this one is about to hear of it
    if (seat && window.localStorage.getItem(userKey(uid)) === null) return;
    engine.current = createSync({
      uid,
      remote,
      store: window.localStorage,
      usage: todaysUsage(),
      lead: seat,
      host: {
        get: () => stateRef.current,
        set: setState,
        online: () => navigator.onLine,
        visible: () => document.visibilityState === "visible",
        report: setReport,
      },
    });
    engine.current.start();
  }, [keyRef, reportStored, seat, setReport, setState, stateRef, stopEngine]);

  useEffect(() => {
    if (!seat) return;
    seat.onLead = startEngine;
    seat.onLost = stopEngine;
  }, [seat, startEngine, stopEngine]);

  const run = useCallback(
    (uid: string, remote: Remote) => {
      stopRetrying();
      window.localStorage.setItem(LAST_UID_KEY, uid);
      source.current = { uid, remote };
      startEngine();
    },
    [startEngine, stopRetrying],
  );

  /** `next`: someone else is signed in already, so the hint is theirs. */
  const toGuest = useCallback((next = false) => {
    const leaving = ownerOf(keyRef.current) ?? accountRef.current?.uid;
    stopEngine();
    source.current = null;
    remoteRef.current = null;
    accountRef.current = null;
    opening.current = null;
    awaitingChoice.current = false;
    stopRetrying();
    setAccount(null);
    setRemembered("");
    setFirstSignIn(null);
    setReport(OFF);
    // Nobody is signed in here any more, unless another window has signed someone else in
    const last = window.localStorage.getItem(LAST_UID_KEY);
    if (!next && (!last || last === leaving)) window.localStorage.removeItem(HINT_KEY);
    if (keyRef.current === STORAGE_KEY) return;
    const loaded = loadState(window.localStorage, toKey(new Date()));
    canSave.current = loaded.canSave;
    show(STORAGE_KEY, loaded.state);
  }, [canSave, keyRef, setReport, show, stopEngine, stopRetrying]);

  /** The guest planner as stored: the only thing that may go into a new account. */
  const storedGuest = useCallback(() => {
    writer.flush();
    return loadState(window.localStorage, toKey(new Date())).state;
  }, [writer]);

  /** Gets the signed-in planner on screen and syncing. Safe to call again after a failure. */
  const open = useCallback(
    async (uid: string) => {
      if (opening.current === uid || engine.current || awaitingChoice.current) return;
      // Open here, and synced by the window that leads
      if (source.current?.uid === uid && keyRef.current === userKey(uid)) return reportStored();
      opening.current = uid;
      const current = () => accountRef.current?.uid === uid;
      setReport({ ...OFF, syncStatus: "starting" });
      try {
        const remote = await createRemote((await getCloud()).db, uid);
        if (!current()) return;
        remoteRef.current = remote;
        const store = window.localStorage;
        // On screen already: what is held for it is newer than or equal to what is stored
        if (keyRef.current === userKey(uid) && hasBase(store, uid)) {
          run(uid, remote);
          return;
        }
        const copy = readUserCopy(store, uid, toKey(new Date()));
        if (copy) {
          show(userKey(uid), copy);
          run(uid, remote);
          return;
        }
        const found = await openAccount(remote, store, uid, stateRef.current, todaysUsage(), turnOf(uid));
        if (!current()) return;
        const changed = !isUntouchedDemo(storedGuest());
        if (found.kind === "cloud") {
          show(userKey(uid), found.state);
          if (changed && !found.there) {
            notify("Opened your saved planner", "What you did before signing in stays on this device.");
          }
          run(uid, remote);
        } else {
          awaitingChoice.current = true;
          setFirstSignIn({ hasGuestChanges: changed });
        }
      } catch (error) {
        if (!current()) return;
        unreadable.current = (error as Error | null)?.message === "unreadable";
        setReport({
          ...OFF,
          syncStatus: navigator.onLine ? "error" : "offline",
          syncMessage: navigator.onLine
            ? "Your saved planner could not be loaded. Trying again shortly."
            : "Connect to the internet to load your saved planner.",
        });
        const later = () => {
          if (retry.current) clearTimeout(retry.current);
          retry.current = setTimeout(() => {
            retry.current = null;
            // Each attempt reads the whole account, from an allowance all users share
            if (unreadable.current && todaysUsage().exceeded()) later();
            else void open(uid);
          }, wait.current);
          wait.current = Math.min(wait.current * 2, MAX_WAIT);
        };
        later();
      } finally {
        if (opening.current === uid) opening.current = null;
      }
    },
    [keyRef, notify, reportStored, run, setReport, show, stateRef, storedGuest],
  );

  const onUser = useCallback(
    (user: CloudUser | null) => {
      if (signingOut.current) return;
      const owner = ownerOf(keyRef.current);
      if (!user) {
        // The copy stays under its own key, so nothing waiting is lost
        if (owner) {
          const kept = window.localStorage.getItem(keyRef.current) !== null;
          notify(
            "You have been signed out",
            kept ? "Sign in again to see your planner. It is kept on this device." : "You signed out in another tab.",
          );
        }
        window.localStorage.removeItem(LAST_UID_KEY);
        toGuest();
        return;
      }
      // Never one person's planner on screen under another's account
      if ((owner && owner !== user.uid) || (accountRef.current && accountRef.current.uid !== user.uid)) toGuest(true);
      accountRef.current = user;
      setAccount(user);
      void open(user.uid);
    },
    [keyRef, notify, open, toGuest],
  );

  const watch = useCallback(async () => {
    unwatch.current ??= watchUser(onUser);
    try {
      await unwatch.current;
    } catch {
      unwatch.current = null;
      setReport({ ...OFF, syncStatus: "offline", syncMessage: "Connect to the internet to sync." });
    }
  }, [onUser, setReport]);

  // Guests never load Firebase: only someone who was signed in is looked up
  useEffect(() => {
    if (!hydrated || !wasSignedIn()) return;
    setRemembered(rememberedName());
    setReport({ ...OFF, syncStatus: "starting" });
    void watch();
  }, [hydrated, setReport, watch]);

  useEffect(() => {
    const wake = () => {
      if (engine.current) engine.current.wake();
      else reportStored();
      if (!navigator.onLine) return;
      if (accountRef.current) {
        // Back online is worth another try; an account that cannot be read waits its turn
        if (!(unreadable.current && retry.current)) void open(accountRef.current.uid);
      } else if (wasSignedIn()) void watch();
    };
    const onStorage = (e: StorageEvent) => {
      // Signed out in another tab: its copy is gone, so leave it
      if (e.key === keyRef.current && e.newValue === null && ownerOf(keyRef.current)) toGuest();
      // Renamed in another tab. Only while that tab has the same person signed in
      const mine = accountRef.current;
      // The question was answered in another window
      if (mine && awaitingChoice.current && e.key === userKey(mine.uid) && e.newValue !== null) {
        awaitingChoice.current = false;
        setFirstSignIn(null);
        void open(mine.uid);
      }
      if (e.key === NAME_KEY && e.newValue && mine && window.localStorage.getItem(LAST_UID_KEY) === mine.uid) {
        accountRef.current = { ...mine, name: e.newValue };
        setAccount(accountRef.current);
      }
    };
    const events = ["online", "offline", "pagehide"] as const;
    events.forEach((name) => window.addEventListener(name, wake));
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("storage", onStorage);
    return () => {
      events.forEach((name) => window.removeEventListener(name, wake));
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("storage", onStorage);
    };
  }, [keyRef, open, reportStored, toGuest, watch]);

  useEffect(() => {
    if (engine.current) engine.current.changed();
    else reportStored();
  }, [reportStored, state]);

  const signIn = useCallback(async () => {
    const user = await signInWithGoogle(); // AuthError reaches the caller
    await watch();
    onUser(user);
  }, [onUser, watch]);

  const saveName = useCallback(async (name: string) => {
    const user = await saveUserName(name);
    if (accountRef.current?.uid !== user.uid) return; // signed out meanwhile
    accountRef.current = user;
    setAccount(user);
  }, []);

  const chooseFirstSignIn = useCallback(
    async (choice: "bring" | "fresh") => {
      const uid = accountRef.current?.uid;
      const remote = remoteRef.current;
      if (!uid || !remote || !awaitingChoice.current || choosing.current) return;
      choosing.current = true;
      try {
        const store = window.localStorage;
        await seat?.take(); // another window may hold an edit that is not stored yet
        const guest = storedGuest();
        // Another device may have filled the account while the question was open
        const turn = turnOf(uid);
        const found = await openAccount(remote, store, uid, guest, todaysUsage(), turn);
        if (accountRef.current?.uid !== uid || !awaitingChoice.current) return;
        const first = found.kind === "empty" && (await turn(() => firstCopy(store, uid, firstPlanner(choice, guest), {}, null)));
        if (accountRef.current?.uid !== uid || !awaitingChoice.current) return;
        if (first === null) {
          notify("Could not start sync", "Browser storage is full or blocked.");
          return;
        }
        if (first && !first.there && choice === "bring") bringDrafts(store, uid);
        awaitingChoice.current = false;
        setFirstSignIn(null);
        show(userKey(uid), first ? first.state : (found as { state: PlannerState }).state);
        if (found.kind === "cloud" && !found.there) {
          notify("This account already has a planner", "It was opened. What is on this device stays here.");
        }
        run(uid, remote);
      } catch {
        notify("Could not reach your account", "Check the connection and choose again.");
      } finally {
        choosing.current = false;
      }
    },
    [notify, run, seat, show, storedGuest],
  );

  /** Changes not yet online, for when no engine is running. */
  const unsaved = useCallback(() => {
    const owner = ownerOf(keyRef.current);
    if (!owner) return 0;
    return countChanges(diffDocs(metaOf(window.localStorage, owner).base, toDocs(stateRef.current)));
  }, [keyRef, stateRef]);

  const signOut = useCallback(
    async (force = false) => {
      const uid = accountRef.current?.uid;
      await seat?.take(); // with what another window has not sent yet
      writer.flush();
      // With the first question still open there is nothing of this account on the device
      if (!force && !awaitingChoice.current) {
        const result = engine.current
          ? await engine.current.flush()
          : { ok: unsaved() === 0, pending: unsaved() };
        if (!result.ok) return result;
      }
      const pending = engine.current || keyRef.current !== STORAGE_KEY ? unsaved() : 0;
      signingOut.current = true;
      try {
        await removeThisDevice(); // phone alerts go with the account, and only it can delete them
        await signOutUser();
      } catch {
        notify("Still signed in", "Sign-out did not work. Please try again.");
        return { ok: false, pending };
      } finally {
        signingOut.current = false;
      }
      stopEngine();
      writer.cancel(); // or it would write the copy back
      if (uid) removeUserData(window.localStorage, uid);
      window.localStorage.removeItem(LAST_UID_KEY);
      toGuest();
      return { ok: true, pending: 0 };
    },
    [keyRef, notify, seat, stopEngine, toGuest, unsaved, writer],
  );

  return {
    account,
    /** First name to greet with, "" for a guest. */
    greetName: firstName(prefsOf(state).name ?? (account ? account.name : remembered)),
    saveName,
    ...report,
    firstSignIn,
    chooseFirstSignIn,
    signIn,
    signOut,
    /** True for a guest with nothing loading, the only time the demo may be reset. */
    isGuest: !account && report.syncStatus === "off",
  };
}
