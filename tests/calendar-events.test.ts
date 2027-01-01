import { describe, expect, it } from "vitest";
import * as ev from "../src/lib/calendar/events";
import { gridMonth, gridWeek } from "../src/lib/calendar/grid";
import { WEEKS_AHEAD } from "../src/lib/ics";
import { createEmptyState } from "../src/lib/seed";
import type { CalendarEvent, PlannerState } from "../src/lib/types";

const event = (id: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id, date: "2027-03-10", title: id, category: "Me", tone: "violet", kind: "event", ...extra,
});
const planner = (...calendarEvents: CalendarEvent[]): PlannerState => ({
  ...createEmptyState("2027-03-10"), calendarEvents, unscheduled: ["a", "b", "c"],
});
const of = (s: PlannerState, id: string) => s.calendarEvents.find((e) => e.id === id)!;

describe("the grid", () => {
  // 1 March 2027 is a Monday
  it("starts the week on the chosen day", () => {
    expect(gridWeek("2027-03-10", 1)[0]).toBe("2027-03-08");
    expect(gridWeek("2027-03-10", 0)[0]).toBe("2027-03-07");
    expect(gridWeek("2027-03-10", 6)[0]).toBe("2027-03-06");
    expect(gridWeek("2027-03-07", 0)[0]).toBe("2027-03-07");
  });
  it("covers the whole month in whole weeks", () => {
    for (const first of [0, 1, 6] as const) {
      for (const month of ["2027-02", "2027-03", "2027-05", "2028-02"]) {
        const cells = gridMonth(`${month}-15`, first);
        expect(cells.length % 7).toBe(0);
        expect(cells.filter((d) => d.startsWith(month)).length).toBeGreaterThanOrEqual(28);
        expect(cells.slice(0, 7)).toContain(`${month}-01`);
        expect(new Set(cells).size).toBe(cells.length);
      }
    }
    expect(gridMonth("2027-03-15")).toHaveLength(35);
  });
});

describe("moving an event", () => {
  const s = planner(event("e", { time: "09:00", durationMin: 30 }), event("other"));
  const from = { date: "2027-03-10", time: "09:00" };
  const to = { date: "2027-03-12", time: "10:15" };

  it("changes the day and time, and Undo puts both back", () => {
    const moved = ev.moveEvent(s, "e", to)!;
    expect(of(moved, "e")).toMatchObject({ ...to, durationMin: 30 });
    expect(of(moved, "other")).toBe(of(s, "other"));
    expect(ev.undoMove(moved, "e", from, to)).toEqual(s);
  });
  it("can make it all day, without leaving an empty time", () => {
    expect("time" in of(ev.moveEvent(s, "e", { date: from.date })!, "e")).toBe(false);
  });
  it("does nothing for no change, a missing event, or an Undo after a later move", () => {
    expect(ev.moveEvent(s, "e", from)).toBeNull();
    expect(ev.moveEvent(s, "x", to)).toBeNull();
    const again = ev.moveEvent(ev.moveEvent(s, "e", to)!, "e", { date: "2027-04-01" })!;
    expect(ev.undoMove(again, "e", from, to)).toBeNull();
  });
});

describe("every week", () => {
  const s = planner(event("e", { time: "09:00" }), event("later", { title: "e", time: "09:00", date: "2027-03-17" }));

  it("writes out the weeks ahead once each, and Undo takes only those away", () => {
    const { state, added } = ev.startWeekly(s, "e")!;
    expect(added).toHaveLength(WEEKS_AHEAD - 1); // 17 March has it already
    expect(of(state, "e").weekly).toBe(true);
    expect(of(state, added[0])).toMatchObject({ date: "2027-03-24", time: "09:00", weekly: true });
    expect(ev.undoStartWeekly(state, "e", added)).toEqual(s);
  });
  it("stops by removing the later weeks only, and Undo brings them back", () => {
    const early = event("early", { title: "e", time: "09:00", weekly: true, date: "2027-03-03" });
    const { state } = ev.startWeekly({ ...s, calendarEvents: [early, of(s, "e")] }, "e")!;
    const stopped = ev.stopWeekly(state, "e")!;
    expect(stopped.state.calendarEvents.map((e) => e.id)).toEqual(["early", "e"]);
    expect(of(stopped.state, "e").weekly).toBeUndefined();
    expect(ev.undoStopWeekly(stopped.state, "e", stopped.removed)!.calendarEvents).toEqual(state.calendarEvents);
  });
  it("makes a new series of one event a week", () => {
    const series = ev.weeklySeries(event("n"));
    expect(series).toHaveLength(WEEKS_AHEAD + 1);
    expect(series[1]).toMatchObject({ date: "2027-03-17", weekly: true });
  });
});

describe("several at once", () => {
  const s = planner(event("e", { title: "Dentist", time: "09:00" }));
  const list = [
    { ...event("x", { title: "Dentist", time: "09:00" }) },
    event("y", { title: "Lunch" }),
    event("z", { title: "lunch " }),
  ];

  it("adds what is new, each once, and Undo removes just that", () => {
    const added = ev.withIds(list, "ics");
    expect(new Set(added.map((e) => e.id)).size).toBe(3);
    const next = ev.addEvents(s, added)!;
    expect(next.calendarEvents.map((e) => e.title)).toEqual(["Dentist", "Lunch"]);
    expect(ev.addEvents(next, added)).toBeNull();
    const back = ev.removeEvents(next, added.map((e) => e.id))!;
    expect(back).toEqual(s);
    expect(ev.removeEvents(back, added.map((e) => e.id))).toBeNull();
  });
});

describe("giving a date", () => {
  const s = planner();
  it("moves a title onto the day, and Undo puts it back where it was", () => {
    const next = ev.scheduleTitle(s, "b", "2027-03-20", "n")!;
    expect(next.unscheduled).toEqual(["a", "c"]);
    expect(of(next, "n")).toMatchObject({ date: "2027-03-20", title: "b", kind: "task" });
    expect(ev.undoSchedule(next, "b", "n", 1)).toEqual(s);
    expect(ev.scheduleTitle(next, "b", "2027-03-21", "m")).toBeNull();
    expect(ev.undoSchedule(s, "b", "n", 1)).toBeNull();
  });
});
