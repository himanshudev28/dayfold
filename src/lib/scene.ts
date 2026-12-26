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

/** The wish for a time of day. While the scene shows the night sky it is night, also after midnight. */
export function greetingAt(minutes: number): string {
  if (sceneAt(minutes) === "night") return "Good night";
  if (minutes < 12 * 60) return "Good morning";
  return minutes < 17 * 60 ? "Good afternoon" : "Good evening";
}
