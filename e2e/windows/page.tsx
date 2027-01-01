/** The planner without its looks: the real store and sync, with auth.ts and remote.ts of this folder in place of Google and Firestore. */
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { PlannerProvider, usePlanner } from "../../src/lib/store";

declare global {
  interface Window {
    planner: ReturnType<typeof usePlanner>;
  }
}

function Shown() {
  const planner = usePlanner();
  const { state, syncStatus, firstSignIn, mode, hydrated } = planner;
  useEffect(() => {
    window.planner = planner;
  });
  const shown = {
    water: state.waterGlasses,
    steps: state.steps,
    minutes: state.focusMinutesToday,
    flowers: state.gardenFlowers.reduce((a, b) => a + b, 0),
    tasks: state.tasks.map((t) => t.title),
    syncStatus,
    asks: Boolean(firstSignIn),
    mode,
  };
  return hydrated ? <pre>{JSON.stringify(shown)}</pre> : null;
}

createRoot(document.getElementById("root")!).render(
  <PlannerProvider>
    <Shown />
  </PlannerProvider>,
);
