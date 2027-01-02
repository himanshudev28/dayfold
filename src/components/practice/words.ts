import type { Move } from "@/lib/practice/catalog";

const clockWords = (s: number) => (s < 120 ? `${s} sec` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} sec` : `${s / 60} min`);

/** "2 sets", "8 reps", "60 sec rest". */
export function moveChips(move: Move): string[] {
  const sets = move.sets ?? 1;
  return [
    move.reps ? `${move.reps} reps` : move.seconds ? clockWords(move.seconds) : "Your pace",
    ...(sets > 1 ? [`${sets} sets`] : []),
    ...(move.kg ? [`${move.kg} kg`] : []),
    ...(move.restSec ? [`${clockWords(move.restSec)} rest`] : []),
  ];
}

export const atClock = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/* No dashes: the starter ids are read back by cutting at the last one */
export const randomPart = () => Math.random().toString(36).slice(2, 8) || "x";
