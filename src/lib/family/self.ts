/**
 * Saving the "You" card once a name was chosen in Settings. That name beats the one
 * kept with the family member, so a new name has to go to both. Pure.
 */
import { prefsOf, setPref } from "../planner-docs";
import { SELF_ID } from "../selfLook";
import type { FamilyMember, PlannerState } from "../types";

type Fields = Pick<FamilyMember, "name" | "role">;

/**
 * `before` is the name the form opened with: one left alone is not written.
 * Returns the next planner and the patch that takes this save back, or null.
 */
export function saveSelf(
  state: PlannerState,
  values: Fields,
  before: string,
): { state: PlannerState; undo: (s: PlannerState) => PlannerState } | null {
  const old = state.family.find((m) => m.id === SELF_ID);
  if (!old) return null;
  const chosen = prefsOf(state).name;
  const renamed = values.name !== before;
  const wrote: Fields = { name: renamed ? values.name : old.name, role: values.role };
  const put = (s: PlannerState, patch: (m: FamilyMember) => FamilyMember): PlannerState => ({
    ...s,
    family: s.family.map((m) => (m.id === SELF_ID ? patch(m) : m)),
  });
  let next = put(state, (m) => ({ ...m, ...wrote, edited: true }));
  if (renamed) next = setPref(next, "name", values.name);
  return {
    state: next,
    // Only what still reads as this save left it: a later change stands
    undo: (s) => {
      const back = put(s, (m) => ({
        ...m,
        name: m.name === wrote.name ? old.name : m.name,
        role: m.role === wrote.role ? old.role : m.role,
        edited: m.name === wrote.name && m.role === wrote.role ? old.edited : m.edited,
      }));
      return renamed && prefsOf(back).name === values.name ? setPref(back, "name", chosen) : back;
    },
  };
}
