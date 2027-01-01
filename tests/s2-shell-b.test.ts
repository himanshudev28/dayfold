/** Time blocks outside Today: planned blocks follow their task, and reminders follow the chosen lead. */
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePlanner, type FakePlanner } from "./helpers/planner";

const planner = vi.hoisted(() => ({ now: null as unknown as FakePlanner }));
vi.mock("@/lib/store", () => ({ usePlanner: () => planner.now, newId: () => "x" }));

import { DayNotesSidebar } from "../src/components/shell/DayNotesSidebar";
import { blockAlert, alertKey } from "../src/lib/blockAlert";
import { KINDS } from "../src/lib/notify";
import { nudgeCandidates, pickNudge } from "../src/lib/nudges";
import { setPref } from "../src/lib/planner-docs";
import type { Lead } from "../src/lib/prefs";
import { buildReminders, refreshDevice, type DeviceDoc } from "../src/lib/push/reminders";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState, ScheduleBlock, TaskItem } from "../src/lib/types";

const TODAY = "2026-12-28";
const zone = process.env.TZ;
const task = (patch: Partial<TaskItem> = {}): TaskItem => ({
  id: "t1", title: "New name", category: "Work", duration: "30m", done: false, starred: false, ...patch,
});
const block = (patch: Partial<ScheduleBlock> = {}): ScheduleBlock => ({
  id: "plan-t1", title: "Old name", startMin: 14 * 60, durationMin: 30, subtitle: "", tone: "blue", category: "Work", ...patch,
});
const state = (blocks = [block()], tasks = [task()]): PlannerState => ({
  ...createEmptyState(TODAY),
  blocks,
  tasks,
  focusSessionsTotal: 0,
  waterGlasses: 8,
  waterGoal: 8,
});
const at = (time: string) => new Date(`${TODAY}T${time}:00`).getTime();
const blockNudge = (s: PlannerState, min: number) => nudgeCandidates(s, TODAY, min).find((n) => n.kind === "block");
const remind = (s: PlannerState) => buildReminders(s, at("06:00"), KINDS).filter((r) => r.kind === "block");

beforeEach(() => {
  process.env.TZ = "Asia/Kolkata";
});
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

describe("a planned block, read by reminders", () => {
  it("is named by its task", () => {
    expect(blockNudge(state(), 13 * 60 + 30)?.title).toBe("New name in 30m");
    expect(remind(state())[0].title).toBe("New name at 14:00");
  });

  it("takes done from the task, and ignores a tick an older window put on the block", () => {
    const olderTick = state([block({ done: true })]);
    expect(blockNudge(olderTick, 13 * 60 + 30)).toBeDefined();
    expect(remind(olderTick)).toHaveLength(1);
    const ticked = state([block()], [task({ done: true })]);
    expect(blockNudge(ticked, 13 * 60 + 30)).toBeUndefined();
    expect(remind(ticked)).toHaveLength(0);
  });
});

describe.each([45, 60, 90] as const)("a lead of %i minutes", (lead: Lead) => {
  const chosen = setPref(state(), "lead", lead);

  it("starts the pop-up that long before", () => {
    expect(blockNudge(chosen, 14 * 60 - lead)).toBeDefined();
    expect(blockNudge(chosen, 14 * 60 - lead - 1)).toBeUndefined();
  });

  it("sends the phone alert that long before", () => {
    expect(remind(chosen)[0].at).toBe(at("14:00") - lead * 60_000);
  });

  it("is kept for a late block as long as it can still arrive in time", () => {
    const late = setPref(state([block({ startMin: 21 * 60 + 30 + lead + 30 })]), "lead", lead);
    const expected = 21 * 60 + 30 + lead + 30 < 24 * 60;
    expect(remind(late)).toHaveLength(expected ? 1 : 0);
  });
});

it("uses 45 minutes when nothing is chosen", () => {
  expect(remind(state())[0].at).toBe(at("13:15"));
});

describe("a longer lead that is already past", () => {
  const device = (s: PlannerState, now: number): DeviceDoc => {
    const items = buildReminders(s, now, ["block"]);
    const nextAt = items[0]?.at ?? null;
    return { uid: "u", endpoint: "e", p256dh: "p", auth: "a", kinds: ["block"], zone: "Asia/Kolkata", items, nextAt, updatedAt: now };
  };
  const times = (doc: DeviceDoc | null) => doc?.items.map((r) => r.at);

  it.each([60, 90] as const)("keeps the waiting alert when the lead becomes %i, and sends it once", (lead) => {
    const listed = device(state(), at("12:45"));
    expect(times(listed)).toEqual([at("13:15")]);
    const chosen = setPref(state(), "lead", lead);
    const next = refreshDevice(listed, chosen, at("13:05")) ?? listed;
    expect(times(next)).toEqual([at("13:15")]);
    // Due and not sent yet: it stays for the next run
    expect(refreshDevice(next, chosen, at("13:20"))).toBeNull();
    // Sent, so gone from the list: it does not come back
    const sent = { ...next, items: [], nextAt: null };
    expect(refreshDevice(sent, chosen, at("13:21"))).toBeNull();
  });

  it("does not bring back one already sent at the longer lead", () => {
    const chosen = setPref(state(), "lead", 90);
    const sent = { ...device(chosen, at("12:00")), items: [], nextAt: null };
    expect(refreshDevice(sent, chosen, at("12:40"))).toBeNull();
  });

  it("does not send one moved earlier as if it were late", () => {
    const listed = device(state([block({ startMin: 16 * 60 })]), at("12:45"));
    const moved = setPref(state([block({ startMin: 13 * 60 })]), "lead", 90);
    expect(times(refreshDevice(listed, moved, at("12:46")))).toEqual([]);
  });
});

it("keeps the small pop-up for blocks other than the one on the card", () => {
  const two = state([block(), block({ id: "b2", title: "Dentist", startMin: 14 * 60 + 10 })]);
  const pick = (carded: string | null) =>
    pickNudge(two, TODAY, 13 * 60 + 58, null, (kind) => kind === "block", carded)?.id;
  expect(pick(null)).toBe("block:plan-t1");
  expect(pick("plan-t1")).toBe("block:b2");
});

describe("the card for a block about to start", () => {
  const due = (s: PlannerState, min: number, answers = {}, showing: string | null = null) =>
    blockAlert(s, min, answers, showing)?.id ?? null;
  const s = state();
  const key = alertKey(s, s.blocks[0]);
  const start = 14 * 60;

  it("comes five minutes before, for planned blocks only", () => {
    expect(due(s, start - 6)).toBeNull();
    expect(due(s, start - 5)).toBe("plan-t1");
    expect(due(s, start + 6)).toBeNull();
    expect(due(state([block({ id: "b1" })]), start - 5)).toBeNull();
  });

  it("stays until answered, and not past the end or a ticked task", () => {
    expect(due(s, start + 20, {}, key)).toBe("plan-t1");
    expect(due(s, start + 30, {}, key)).toBeNull();
    expect(due(state([block()], [task({ done: true })]), start, {}, key)).toBeNull();
    expect(due(state([block({ done: true })]), start)).toBe("plan-t1");
  });

  it("comes back after a snooze, and never after Start", () => {
    const snoozed = { [key]: start + 5 };
    expect(due(s, start + 4, snoozed, key)).toBeNull();
    expect(due(s, start + 5, snoozed)).toBe("plan-t1");
    expect(due(s, start, { [key]: "answered" as const }, key)).toBeNull();
  });

  it("is one at a time: the earlier block, until it is answered", () => {
    const two = state([block({ id: "plan-t2", startMin: start + 3 }), block()], [task(), task({ id: "t2" })]);
    expect(due(two, start)).toBe("plan-t1");
    expect(due(two, start, { [key]: "answered" as const })).toBe("plan-t2");
  });
});

describe("Day notes, Coming up next", () => {
  const draw = (s: PlannerState) => {
    planner.now = fakePlanner(s, { notesDrawerOpen: false, firstSignIn: null, syncStatus: "off", notice: null });
    return renderToStaticMarkup(React.createElement(DayNotesSidebar));
  };

  // The server draw reads a fixed 09:54, made in the zone the run started in
  beforeEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  const now = { startMin: 9 * 60 + 30, durationMin: 60 };

  it("shows the task's title, with no stray dot when there is no subtitle", () => {
    const html = draw(state([block(now)]));
    expect(html).toContain("New name");
    expect(html).not.toContain("Old name");
    expect(html).toContain("09:30–10:30</div>");
    expect(draw(state([block({ ...now, subtitle: "Desk" })]))).toContain("09:30–10:30 · Desk");
  });

  it("shows the task's tick and not the block's", () => {
    expect(draw(state([block({ ...now, done: true })]))).toContain(">Now<");
    expect(draw(state([block(now)], [task({ done: true })]))).toContain("Done");
  });
});
