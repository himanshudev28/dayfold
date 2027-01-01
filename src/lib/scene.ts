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

/**
 * Where the sun or the moon stands at an hour of the day (0 to 24), in the hero's
 * drawing units. The sun is up while the scene is not night; the moon has the rest.
 */
export function sunSpot(hour: number): { x: number; y: number } {
  const night = sceneAt(Math.round(hour * 60)) === "night";
  const t = night ? ((hour - 20.5 + 24) % 24) / 9 : (hour - 5.5) / 15;
  const lift = Math.sin(Math.PI * t);
  return night
    ? { x: Math.round(760 + 120 * t), y: Math.round(320 - 40 * lift) }
    : { x: Math.round(680 + 180 * t), y: Math.round(420 - 80 * lift) };
}

/** The lines that take turns under the greeting: what is left of the day, then the habits. */
export function heroLines(day: {
  left: number;
  planned: number;
  noun: string;
  habits: number;
  habitsLeft: number;
}): string[] {
  const { left, planned, noun, habits, habitsLeft } = day;
  const lines = [
    left > 0
      ? `${left} ${left === 1 ? noun : `${noun}s`} to go. You've got this.`
      : planned > 0
      ? "The plan is done. Anything else is a bonus."
      : "Nothing planned. The day is yours.",
  ];
  if (habits > 0) {
    lines.push(
      habitsLeft > 0
        ? `${habitsLeft} ${habitsLeft === 1 ? "habit" : "habits"} left to tick. Small ones count.`
        : "Every habit ticked. Lovely work.",
    );
  }
  return lines;
}
