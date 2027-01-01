import { describe, expect, it } from "vitest";
import { starterFor, type Move } from "../src/lib/practice/catalog";
import {
  back, createSession, currentStep, historyOf, isPracticeBlock, next, pause, practiceBlockId,
  progress, restore, resume, routineOfBlock, secondsLeft, serialise, start, stepsOf, tick,
  type Session,
} from "../src/lib/practice/session";
import type { DayRecord } from "../src/lib/types";

const moves: Move[] = [
  { id: "a", name: "Plank", seconds: 30, sets: 2, restSec: 10 },
  { id: "b", name: "Squats", reps: 10, restSec: 20 },
];
const T = 1_000_000;
const ready = () => createSession("home", moves);
const roundTrip = (s: Session) => restore(JSON.parse(JSON.stringify(serialise(s))));

describe("stepper", () => {
  it("goes through sets and rest to done", () => {
    let s = start(ready(), T);
    expect([s.phase, currentStep(s)!.set, secondsLeft(s, T)]).toEqual(["move", 1, 30]);
    expect(tick(s, T + 29_999)).toBe(s);
    s = tick(s, T + 30_000);
    expect([s.phase, secondsLeft(s, T + 30_000)]).toEqual(["rest", 10]);
    s = tick(s, T + 40_000);
    expect([s.phase, currentStep(s)!.set]).toEqual(["move", 2]);
    s = tick(s, T + 70_000);
    s = tick(s, T + 80_000);
    expect([s.phase, currentStep(s)!.move.id, secondsLeft(s, T)]).toEqual(["move", "b", null]);
    expect(tick(s, T + 999_999)).toBe(s); // a counted move waits
    s = next(s, T + 100_000);
    expect(s.phase).toBe("done"); // no rest after the last one
    expect(currentStep(s)).toBeNull();
  });

  it("catches up from the end times after a hidden tab, and stops at a counted move", () => {
    const s = start(ready(), T);
    const late = tick(s, T + 45_000);
    expect([late.phase, currentStep(late)!.set, secondsLeft(late, T + 45_000)]).toEqual(["move", 2, 25]);
    expect(currentStep(tick(s, T + 3_600_000))!.move.id).toBe("b");
  });

  it("keeps the time across a long pause", () => {
    let s = pause(start(ready(), T), T + 12_000);
    expect(tick(s, T + 3_600_000)).toBe(s);
    expect(secondsLeft(s, T + 3_600_000)).toBe(18);
    s = resume(s, T + 3_600_000);
    expect([secondsLeft(s, T + 3_600_000), s.endsAt]).toEqual([18, T + 3_618_000]);
    expect(pause(ready(), T)).toEqual(ready());
  });

  it("stays paused through next and back", () => {
    const s = next(pause(start(ready(), T), T + 5_000), T + 6_000);
    expect([s.phase, s.paused, secondsLeft(s, T + 99_000)]).toEqual(["rest", true, 10]);
    expect(back(s, T + 7_000).leftMs).toBe(30_000);
  });

  it("goes back over rests, and restarts the first move", () => {
    const first = start(ready(), T);
    const again = back(first, T + 20_000);
    expect([again.phase, again.at, secondsLeft(again, T + 20_000)]).toEqual(["move", 0, 30]);
    expect(back(next(next(first, T), T), T).at).toBe(0); // set 2 to set 1
    expect(back(next(first, T), T).at).toBe(0); // rest to its move
    const done: Session = tick(next(tick(first, T + 3_600_000), T), T);
    expect(currentStep(back(done, T))!.move.id).toBe("b");
    expect(back(ready(), T)).toEqual(ready());
  });

  it("does not start with no moves", () => {
    const empty = createSession("yoga", []);
    expect(start(empty, T)).toBe(empty);
  });

  it("reports progress across the session", () => {
    expect(progress(ready(), T)).toEqual({ step: 0, steps: 3, secondsDone: 0, secondsTotal: 110 });
    const s = next(next(start(ready(), T), T), T); // set 2 of the plank
    expect(progress(s, T + 12_000)).toMatchObject({ step: 2, secondsDone: 52 });
    const done = next(tick(s, T + 3_600_000), T);
    expect(progress(done, T)).toMatchObject({ step: 3, secondsDone: 110 });
  });

  it("restores from the serialised form in every state", () => {
    const running = start(ready(), T);
    const counted = tick(running, T + 3_600_000);
    for (const s of [ready(), running, pause(running, T + 1), counted, pause(counted, T), next(counted, T)]) {
      expect(roundTrip(s)).toEqual(s);
    }
    const back2 = roundTrip(running)!;
    expect(tick(back2, T + 31_000).phase).toBe("rest");
  });

  it("refuses damaged data", () => {
    const s = start(ready(), T);
    for (const bad of [
      null, "x", {}, { ...s, v: 2 }, { ...s, routine: "swim" }, { ...s, at: 99 }, { ...s, phase: "rest" },
      { ...s, endsAt: null }, { ...s, paused: true }, { ...s, moves: [{ id: 1 }] }, { ...s, moves: null },
      { ...s, moves: [{ id: "a", name: "x", sets: 1e12 }] }, { ...s, phase: "done" },
    ]) {
      expect(restore(bad)).toBeNull();
    }
  });

  it("gives every starter routine a session that can be finished", () => {
    for (const routine of ["yoga", "gym", "home"] as const) {
      let s = start(createSession(routine, starterFor(routine)), T);
      for (let i = 0; i < stepsOf(s.moves).length; i++) s = next(s, T);
      expect(s.phase).toBe("done");
    }
  });
});

describe("blocks and history", () => {
  it("names and recognises a practice block", () => {
    expect(practiceBlockId("yoga", "ab12")).toBe("practice-yoga-ab12");
    expect(isPracticeBlock("practice-home-x-y")).toBe(true);
    expect(routineOfBlock("practice-gym-1")).toBe("gym");
    for (const id of ["b1", "practice-swim-1", "practice-yoga-", "my-practice-yoga-1"]) {
      expect(isPracticeBlock(id)).toBe(false);
    }
  });

  it("counts done practice blocks in past days, per routine and week", () => {
    const day = (...blocks: [string, boolean?][]) =>
      ({ blocks: blocks.map(([id, done]) => ({ id, done })) }) as unknown as DayRecord;
    const days = {
      "2026-12-27": day(["practice-yoga-1", true]), // a Sunday: the week of 21 Dec
      "2026-12-28": day(["practice-yoga-2", true], ["practice-gym-3", true], ["practice-home-4"]),
      "2026-12-31": day(["practice-home-5", true], ["work", true]),
      "2027-01-01": day(["practice-gym-6", true]), // today
    };
    expect(historyOf(days, "2027-01-01")).toEqual({
      yoga: 2, gym: 1, home: 1, total: 4,
      weeks: [
        { week: "2026-12-28", yoga: 1, gym: 1, home: 1, total: 3 },
        { week: "2026-12-21", yoga: 1, gym: 0, home: 0, total: 1 },
      ],
    });
    expect(historyOf({}, "2027-01-01")).toEqual({ yoga: 0, gym: 0, home: 0, total: 0, weeks: [] });
  });
});
