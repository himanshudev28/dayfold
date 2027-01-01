/** What of Today is shown, by the person's choices. Pure. */
import { prefsOf } from "../planner-docs";
import { TODAY_CARDS, TODAY_TILES, type TodayCardId, type TodayTileId } from "../prefs";
import type { PlannerState, ViewId } from "../types";

type Chosen = Pick<PlannerState, "prefs">;

export const cardShown = (state: Chosen, id: TodayCardId) => !prefsOf(state).hiddenCards.includes(id);

export const pageShown = (state: Chosen, view: ViewId) => !prefsOf(state).hiddenPages.includes(view);

/** The tiles to draw, in their usual order. A hidden page takes its tile with it. */
export function shownTiles(state: Chosen): TodayTileId[] {
  const { tiles } = prefsOf(state);
  return TODAY_TILES.filter((t) => (!tiles || tiles.includes(t.id)) && pageShown(state, t.page)).map((t) => t.id);
}

export { TODAY_CARDS, TODAY_TILES };
