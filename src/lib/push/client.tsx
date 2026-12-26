"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { wasSignedIn } from "../cloud/auth";
import { cloudConfigured } from "../cloud/client";
import { useNotifyPrefs } from "../notify";
import { isIos, onPhone, useInstall } from "../pwa";
import { usePlanner } from "../store";
import {
  addThisDevice,
  createTimer,
  planText,
  pushConfigured,
  readRecord,
  recordText,
  removeThisDevice,
  syncDevices,
  watchRecord,
} from "./device";

export type PhoneStatus =
  | "unavailable" // not set up on this site, or the browser cannot: show no phone switches
  | "install" // must be opened as the installed app first
  | "signin"
  | "blocked" // permission was refused in the phone's settings
  | "off"
  | "on";
export interface PhonePush {
  status: PhoneStatus;
  busy: boolean;
  /** Call from a tap: it asks for permission. Rejects with an Error whose message can be shown. */
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

/** What decides the status, apart from React. */
export interface PhoneFacts {
  /** The site has a push key and a Firebase project. */
  configured: boolean;
  device: "ios" | "phone" | "desktop";
  /** The browser can receive push here. An iPhone only can inside the installed app. */
  supported: boolean;
  installed: boolean;
  signedIn: boolean;
  permission: string;
  /** Switched on, with this person's subscription saved. */
  subscribed: boolean;
}

export function phoneStatus(f: PhoneFacts): PhoneStatus {
  if (!f.configured) return "unavailable";
  if (f.device === "ios" && !f.installed) return "install";
  if (!f.supported) return "unavailable";
  if (f.device === "phone" && !f.installed) return "install";
  if (!f.signedIn) return "signin";
  if (f.permission === "denied") return "blocked";
  return f.subscribed && f.permission === "granted" ? "on" : "off";
}

const deviceKind = (): PhoneFacts["device"] =>
  isIos(navigator.userAgent, navigator.maxTouchPoints) ? "ios" : onPhone() ? "phone" : "desktop";

const configured = () => pushConfigured() && cloudConfigured();
const supported = () =>
  window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Permission and this device's record as one text; "" on the server. */
const readEnv = () => `${"Notification" in window ? Notification.permission : "denied"}|${recordText()}`;
function watchEnv(listener: () => void) {
  const stop = watchRecord(listener);
  // Permission is changed in the system settings, so look again on coming back
  const events = ["focus", "pageshow", "storage"] as const;
  events.forEach((name) => window.addEventListener(name, listener));
  document.addEventListener("visibilitychange", listener);
  return () => {
    stop();
    events.forEach((name) => window.removeEventListener(name, listener));
    document.removeEventListener("visibilitychange", listener);
  };
}
const useEnv = () => useSyncExternalStore(watchEnv, readEnv, () => "");

export function usePhonePush(): PhonePush {
  const { state, owner, account, syncStatus } = usePlanner();
  const prefs = useNotifyPrefs();
  const { installed } = useInstall();
  const env = useEnv();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const status = useMemo((): PhoneStatus => {
    if (!env) return "unavailable";
    const cutAt = env.indexOf("|");
    const record = readRecord(env.slice(cutAt + 1));
    return phoneStatus({
      configured: configured(),
      device: deviceKind(),
      supported: supported(),
      installed,
      // Someone from the last visit counts while Firebase is still loading, or offline
      signedIn: account !== null || syncStatus !== "off",
      permission: env.slice(0, cutAt),
      subscribed: prefs.phone.on && record !== null && (!account || record.uid === account.uid),
    });
  }, [account, env, installed, prefs, syncStatus]);

  const once = async (work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const enable = () =>
    once(async () => {
      if (status === "unavailable") throw new Error("Alerts are not available in this browser.");
      if (status === "install") throw new Error("Open Dayfold from its icon first, then turn on alerts.");
      if (!navigator.onLine) throw new Error("You seem to be offline. Connect to the internet, then try again.");
      if (!account) {
        throw new Error(
          status === "signin"
            ? "Sign in first, then turn on alerts."
            : "Your account is still connecting. Try again in a moment.",
        );
      }
      // Nothing may be awaited before this, or the browser no longer sees the tap
      const permission = await Notification.requestPermission();
      if (permission === "denied") {
        throw new Error("Notifications are blocked for Dayfold. Allow them in your device settings, then try again.");
      }
      if (permission !== "granted") throw new Error("Alerts need your permission. Try again and choose Allow.");
      try {
        await addThisDevice(account.uid, owner === account.uid ? state : null, prefs);
      } catch {
        throw new Error("Alerts could not be turned on. Check the connection and try again.");
      }
    });

  const disable = () =>
    once(async () => {
      if (!(await removeThisDevice())) {
        throw new Error("Alerts could not be turned off. Check the connection and try again.");
      }
    });

  return { status, busy, enable, disable };
}

/** Mounted once; keeps this user's reminder lists current. */
export function PushSync() {
  const { state, owner, account, syncStatus, lastSyncedAt } = usePlanner();
  const prefs = useNotifyPrefs();
  const record = readRecord(useEnv().replace(/^[^|]*\|/, ""));
  const uid = account?.uid ?? null;

  // Only with the account's own planner on screen, and nothing on its way to the server
  const ready = uid !== null && owner === uid && syncStatus === "saved" && configured();

  const now = useRef({ uid, state, prefs });
  now.current = { uid, state, prefs };
  /** What the lists were last made from. */
  const done = useRef("");
  const [timer] = useState(() =>
    createTimer(async () => {
      const { uid, state, prefs } = now.current;
      if (!uid) return true;
      const text = `${uid} ${planText(state, prefs, Date.now())}`;
      if (text === done.current) return true;
      try {
        await syncDevices(uid, state);
        done.current = text;
        return true;
      } catch {
        return false;
      }
    }),
  );

  /** From here on only a new sync proves that the planner on screen is up to date. */
  const since = useRef(0);

  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== "visible") return timer.hidden();
      since.current = Date.now();
      done.current = ""; // another device may have been added meanwhile
      timer.opened();
    };
    look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("pagehide", timer.hidden);
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("pagehide", timer.hidden);
      timer.stop();
    };
  }, [timer]);

  // Sync stops listening then, and says "saved" again before it has caught up
  const trouble = syncStatus === "offline" || syncStatus === "error" || syncStatus === "paused";
  useEffect(() => {
    if (trouble) since.current = Date.now();
  }, [trouble, lastSyncedAt]);

  // After every render, as `since` is not part of one
  useEffect(() => timer.setReady(ready && lastSyncedAt !== null && lastSyncedAt > since.current));

  const before = useRef<{ state: typeof state; prefs: typeof prefs } | null>(null);
  useEffect(() => {
    const changed = before.current && (before.current.state !== state || before.current.prefs !== prefs);
    // A change while the app is away comes from an old planner. The next opening looks anyway
    if (changed && document.visibilityState === "visible") timer.edited();
    before.current = { state, prefs };
  }, [prefs, state, timer]);

  // Signed out by Google, or another person signed in: these alerts are not theirs
  const stranger = record !== null && (uid ? record.uid !== uid : syncStatus === "off" && owner === "guest");
  useEffect(() => {
    if (stranger && (uid || !wasSignedIn())) void removeThisDevice();
  }, [stranger, uid]);

  return null;
}
