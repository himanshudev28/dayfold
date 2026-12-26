import type { SceneMode } from "./types";

/** The hour each scene begins; before dawn it is still night. */
const STARTS: [SceneMode, number][] = [
  ["night", 20.5],
  ["dusk", 17.5],
  ["day", 8],
  ["dawn", 5.5],
];

/** The hero scene that belongs to a time of day, in minutes since midnight. */
export const sceneAt = (minutes: number): SceneMode =>
  STARTS.find(([, hour]) => minutes >= hour * 60)?.[0] ?? "night";
