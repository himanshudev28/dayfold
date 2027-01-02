"use client";

import { useCallback, useEffect, useState } from "react";
import type { Move, Routine } from "@/lib/practice/catalog";
import * as player from "@/lib/practice/session";

/** What a reload picks up again: this visit's session, never part of the planner. */
export interface Playing {
  session: player.Session;
  /** The player is on screen. */
  open: boolean;
  blockId: string;
  startedAt: number;
  /** Whose planner it was started in. */
  owner: string;
  /** It has been put on the day as finished. */
  recorded: boolean;
}

const KEY = "dayfold_practice_session";

function stored(owner: string): Playing | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as Playing | null;
    const session = value && player.restore(value.session);
    return value && session && value.owner === owner && typeof value.blockId === "string" && Number.isFinite(value.startedAt)
      ? { ...value, session }
      : null;
  } catch {
    return null;
  }
}

function keep(value: Playing | null) {
  try {
    if (value) window.sessionStorage.setItem(KEY, JSON.stringify(value));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // kept in memory only
  }
}

const running = (p: Playing | null) => !!p && (p.session.phase === "move" || p.session.phase === "rest");

/** Keeps the screen on while `on`, where the browser can. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const got = await navigator.wakeLock.request("screen");
        if (over) void got.release();
        else lock = got;
      } catch {
        // refused (battery saver): the practice goes on
      }
    };
    void ask();
    // The browser lets go of the lock when the page is hidden
    document.addEventListener("visibilitychange", ask);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}

export function usePlayer(owner: string) {
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const found = stored(owner);
    const at = Date.now();
    setNow(at);
    setPlaying(found && { ...found, session: player.tick(found.session, at) });
    setReady(true);
  }, [owner]);

  useEffect(() => {
    if (ready && (!playing || playing.owner === owner)) keep(playing);
  }, [playing, ready, owner]);

  const ends = playing?.session.endsAt ?? null;
  useEffect(() => {
    if (ends === null) return;
    const check = () => {
      const at = Date.now();
      setNow(at);
      setPlaying((p) => {
        if (!p) return p;
        const session = player.tick(p.session, at);
        return session === p.session ? p : { ...p, session };
      });
    };
    const every = setInterval(check, 200);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(every);
      document.removeEventListener("visibilitychange", check);
    };
  }, [ends]);

  useWakeLock(!!playing?.open && running(playing) && !playing.session.paused);

  const step = useCallback((fn: (s: player.Session, now: number) => player.Session) => {
    const at = Date.now();
    setNow(at);
    setPlaying((p) => p && { ...p, session: fn(p.session, at) });
  }, []);

  return {
    playing,
    now,
    start: useCallback(
      (routine: Routine, moves: Move[], blockId: string) => {
        const at = Date.now();
        setNow(at);
        const session = player.start(player.createSession(routine, moves), at);
        setPlaying({ session, open: true, blockId, startedAt: at, owner, recorded: false });
      },
      [owner],
    ),
    next: useCallback(() => step(player.next), [step]),
    back: useCallback(() => step(player.back), [step]),
    toggle: useCallback(() => step((s, at) => (s.paused ? player.resume(s, at) : player.pause(s, at))), [step]),
    /** Closing holds the session; a finished one is let go. */
    close: useCallback(() => {
      const at = Date.now();
      setNow(at);
      setPlaying((p) => {
        if (!p || p.session.phase === "done") return null;
        return { ...p, open: false, session: player.pause(p.session, at) };
      });
    }, []),
    reopen: useCallback(() => setPlaying((p) => p && { ...p, open: true }), []),
    end: useCallback(() => setPlaying(null), []),
    recorded: useCallback(() => setPlaying((p) => p && { ...p, recorded: true }), []),
  };
}
