/* Gift ideas. Adding, ticking and deleting are the store's; rewording is here. */
import type { PlannerState } from "../types";

export function renameGift(state: PlannerState, birthdayId: string, giftId: string, text: string): PlannerState | null {
  const clean = text.trim();
  const person = state.birthdays.find((b) => b.id === birthdayId);
  if (!clean || !person?.gifts.some((g) => g.id === giftId)) return null;
  return {
    ...state,
    birthdays: state.birthdays.map((b) =>
      b.id === birthdayId ? { ...b, gifts: b.gifts.map((g) => (g.id === giftId ? { ...g, text: clean } : g)) } : b
    ),
  };
}
