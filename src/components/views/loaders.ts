/** One import per view that is not in the first load. Calling one early warms its chunk. */
import type { ViewId } from "@/lib/types";

export const VIEW_LOADERS = {
  calendar: () => import("./CalendarView"),
  plans: () => import("./PlansView"),
  health: () => import("./HealthView"),
  practice: () => import("./PracticeView"),
  money: () => import("./MoneyView"),
  family: () => import("./FamilyView"),
  library: () => import("./LibraryView"),
  journal: () => import("./JournalView"),
  settings: () => import("./SettingsView"),
};

export function preloadView(view: ViewId): void {
  // A failed download (offline) is tried again when the view is opened
  if (view !== "today") void VIEW_LOADERS[view]().catch(() => {});
}
