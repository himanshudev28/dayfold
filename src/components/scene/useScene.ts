"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { sceneAt } from "@/lib/scene";
import type { SceneMode } from "@/lib/types";
import { useNow } from "@/lib/useNow";

/*
 * The time of day every scene is drawn for: the live one, unless another was
 * picked as a preview. The preview is shared by the hero and the banners, lives
 * in memory only, and lapses once the clock moves on to the next scene.
 */
interface Preview {
  scene: SceneMode;
  /** The live scene when it was picked. */
  during: SceneMode;
}

let preview: Preview | null = null;
const listeners = new Set<() => void>();

function set(next: Preview | null) {
  preview = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const read = () => preview;
/* The server has no preview, and useNow gives it a fixed time, so the first render matches */
const onServer = () => null;

export function useScene() {
  const now = useNow(60 * 1000);
  const liveScene = sceneAt(now.getHours() * 60 + now.getMinutes());
  const picked = useSyncExternalStore(subscribe, read, onServer);
  const scene = picked?.during === liveScene ? picked.scene : liveScene;

  // A lapsed preview must not come back when the same scene comes round tomorrow
  useEffect(() => {
    if (preview && preview.during !== liveScene) set(null);
  }, [liveScene]);

  /** Preview a scene; the live one, or null, goes back to following the clock. */
  const setPreview = useCallback(
    (next: SceneMode | null) =>
      set(next && next !== liveScene ? { scene: next, during: liveScene } : null),
    [liveScene],
  );

  return { scene, liveScene, isLive: scene === liveScene, setPreview };
}
