import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toKey } from "../src/lib/dates";
import { isDuplicate, MAX_ICS_EVENTS, newEvents, parseIcs, WEEKS_AHEAD } from "../src/lib/ics";
import type { CalendarEvent } from "../src/lib/types";

const TODAY = "2027-01-01";
const cal = (...lines: string[]) => ["BEGIN:VCALENDAR", "BEGIN:VEVENT", ...lines, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
const one = (...lines: string[]) => parseIcs(cal("SUMMARY:x", ...lines), TODAY).events[0];
/** What the reader's clock shows at a moment given in UTC. */
const here = (iso: string) => {
  const d = new Date(iso);
  return { date: toKey(d), time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
};

describe("parseIcs: an exported file", () => {
  const r = parseIcs(readFileSync("tests/fixtures/google-export.ics", "utf8"), TODAY);
  const titled = (t: string) => r.events.filter((e) => e.title.startsWith(t));

  it("counts what it left out and what it changed", () => {
    expect({ n: r.events.length, skipped: r.skipped, simplified: r.simplified, capped: r.capped }).toEqual({
      n: 8, skipped: 2, simplified: 3, capped: false,
    });
  });

  it("writes a weekly event out on the local clock", () => {
    expect(titled("Team").map((e) => ({ date: e.date, time: e.time }))).toEqual(
      ["04", "11", "18", "25"].map((d) => here(`2027-01-${d}T04:30:00Z`)),
    );
    expect(titled("Team")[0]).toMatchObject({ weekly: true, durationMin: 30, category: "Me", tone: "violet", kind: "event" });
  });

  it("converts a zoned time and unfolds and unescapes the title", () => {
    const [call] = titled("Review");
    expect(call).toEqual({
      ...here("2027-01-15T14:00:00Z"),
      title: "Review call; plans, budget and a very long title that the export folds onto a second line",
      durationMin: 90, category: "Me", tone: "violet", kind: "event",
    });
  });

  it("keeps all-day dates, takes a yearly one to its next date and brings other repeats in once", () => {
    expect(titled("Nani")).toEqual([expect.objectContaining({ date: "2027-03-12" })]);
    expect(titled("Nani")[0].time).toBeUndefined();
    expect(titled("Goa").map((e) => e.date)).toEqual(["2027-02-20"]);
    expect(titled("Yoga")).toHaveLength(1);
    expect(titled("Yoga")[0].weekly).toBeUndefined();
    expect(titled("Yoga")[0]).toMatchObject(here("2027-01-06T01:30:00Z"));
  });

  it("does not bring the same events in twice", () => {
    const existing: CalendarEvent[] = r.events.map((e, i) => ({ ...e, id: `ce${i}` }));
    expect(newEvents(r.events, existing)).toEqual([]);
    expect(newEvents([...r.events, ...r.events], [])).toHaveLength(8);
    expect(isDuplicate({ ...r.events[0], title: "  TEAM STAND-UP " }, existing)).toBe(true);
    expect(isDuplicate({ ...r.events[0], time: "23:59" }, existing)).toBe(false);
  });
});

describe("parseIcs: forms and limits", () => {
  it("takes a floating time as written", () => {
    expect(one("DTSTART:20270105T233000")).toMatchObject({ date: "2027-01-05", time: "23:30" });
  });

  it("reads Windows zone names, and an unknown zone as written", () => {
    expect(one("DTSTART;TZID=India Standard Time:20270105T090000")).toMatchObject(here("2027-01-05T03:30:00Z"));
    expect(one('DTSTART;TZID="(UTC+99) Nowhere: x":20270105T090000')).toMatchObject({ time: "09:00" });
  });

  it("follows summer time in the event's own zone", () => {
    const r = parseIcs(cal("SUMMARY:x", "DTSTART;TZID=Europe/London:20270322T100000", "RRULE:FREQ=WEEKLY;COUNT=2"), TODAY);
    expect(r.events.map((e) => e.time)).toEqual(
      ["2027-03-22T10:00:00Z", "2027-03-29T09:00:00Z"].map((i) => here(i).time),
    );
  });

  it("starts an old weekly event at today and stops at the horizon or UNTIL", () => {
    const old = parseIcs(cal("SUMMARY:x", "DTSTART;VALUE=DATE:20200106", "RRULE:FREQ=WEEKLY"), TODAY).events;
    expect(old[0].date).toBe("2027-01-04");
    expect(old).toHaveLength(WEEKS_AHEAD);
    const until = parseIcs(cal("SUMMARY:x", "DTSTART;VALUE=DATE:20270104", "RRULE:FREQ=WEEKLY;UNTIL=20270118"), TODAY);
    expect(until.events.map((e) => e.date)).toEqual(["2027-01-04", "2027-01-11", "2027-01-18"]);
  });

  it("brings an ended series in once, on its first date, as simplified", () => {
    for (const extra of [["RRULE:FREQ=WEEKLY;COUNT=2"], ["RRULE:FREQ=WEEKLY;UNTIL=20201231"]]) {
      const r = parseIcs(cal("SUMMARY:x", "DTSTART;VALUE=DATE:20200106", ...extra), TODAY);
      expect(r).toMatchObject({ simplified: 1, events: [{ date: "2020-01-06" }] });
      expect(r.events).toHaveLength(1);
    }
  });

  it("writes out a weekly event without its cancelled and moved weeks", () => {
    const text = [
      "BEGIN:VEVENT", "UID:g", "SUMMARY:Gym", "DTSTART;TZID=Asia/Kolkata:20250106T180000",
      "RRULE:FREQ=WEEKLY", "EXDATE;TZID=Asia/Kolkata:20250113T180000,20270111T180000", "END:VEVENT",
      "BEGIN:VEVENT", "UID:g", "SUMMARY:Gym moved", "RECURRENCE-ID;TZID=Asia/Kolkata:20270118T180000",
      "DTSTART;TZID=Asia/Kolkata:20270119T180000", "END:VEVENT",
    ].join("\n");
    const r = parseIcs(text, TODAY);
    const gym = r.events.filter((e) => e.title === "Gym").map((e) => e.date);
    expect(gym.slice(0, 2)).toEqual(["04", "25"].map((d) => here(`2027-01-${d}T12:30:00Z`).date));
    expect(gym).toHaveLength(WEEKS_AHEAD - 2);
    expect(r.events.filter((e) => e.title === "Gym moved").map((e) => e.date)).toEqual([here("2027-01-19T12:30:00Z").date]);
    expect(r.simplified).toBe(0);
  });

  it.each([
    ["20200106", "FREQ=WEEKLY;INTERVAL=2", "2027-01-11"],
    ["20200106", "FREQ=WEEKLY;BYDAY=MO,WE", "2027-01-04"],
    ["20250101", "FREQ=DAILY", "2027-01-01"],
    ["20250115", "FREQ=MONTHLY", "2027-01-15"],
    ["20250114", "FREQ=MONTHLY;BYDAY=2TU", "2027-01-12"],
    ["20250131", "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1", "2027-01-29"],
    ["20200229", "FREQ=YEARLY", "2028-02-29"],
    ["20260110", "FREQ=MONTHLY;COUNT=13", "2027-01-10"],
    ["20260110", "FREQ=MONTHLY;COUNT=12", "2026-01-10"],
  ])("puts a repeat from %s (%s) on its next date", (from, rule, date) => {
    const r = parseIcs(cal("SUMMARY:x", `DTSTART;VALUE=DATE:${from}`, `RRULE:${rule}`), TODAY);
    expect([r.events.map((e) => e.date), r.simplified]).toEqual([[date], 1]);
  });

  it("keeps what is coming when the file is over the cap", () => {
    const event = (title: string, date: string, ...extra: string[]) =>
      ["BEGIN:VEVENT", `SUMMARY:${title}`, `DTSTART;VALUE=DATE:${date}`, ...extra, "END:VEVENT"].join("\n");
    const old = Array.from({ length: 600 }, (_, i) => event(`old ${i}`, "20200301"));
    const r = parseIcs([...old, event("Next week", "20270108")].join("\n"), TODAY);
    expect([r.events.length, r.skipped, r.capped]).toEqual([MAX_ICS_EVENTS, 101, true]);
    expect(r.events.at(-1)!.title).toBe("Next week");

    const classes = Array.from({ length: 30 }, (_, i) => event(`class ${i}`, "20260105", "RRULE:FREQ=WEEKLY"));
    const full = parseIcs([...classes, event("Doctor", "20270601")].join("\n"), TODAY);
    expect(full.events.map((e) => e.title)).toContain("Doctor");

    // A second import, with the calendar passed in, brings the rest
    const existing = r.events.map((e, i) => ({ ...e, id: `ce${i}` }));
    const again = parseIcs([...old, event("Next week", "20270108")].join("\n"), TODAY, existing);
    expect([again.events.length, again.duplicates, again.skipped, again.capped]).toEqual([101, 500, 0, false]);
  });

  it("reads DURATION and unfolds with tabs and bare newlines", () => {
    const text = "BEGIN:VEVENT\nSUMMARY:Long\n\tword\nDTSTART:20270105T090000\nDURATION:PT1H30M\nEND:VEVENT";
    expect(parseIcs(text, TODAY).events[0]).toMatchObject({ title: "Longword", durationMin: 90 });
  });

  it("never throws on bad input", () => {
    for (const text of ["", "hello", "BEGIN:VEVENT", "\u0000\u0001", "BEGIN:VEVENT\nDTSTART:99999999\nEND:VEVENT",
      cal("DTSTART:20270230"), cal("DTSTART:20270105T990000"), null as unknown as string]) {
      expect(parseIcs(text, TODAY).events).toEqual([]);
    }
    expect(parseIcs("BEGIN:VEVENT", TODAY).skipped).toBe(1);
  });

  it("does not hang on a line built to make a pattern backtrack", () => {
    const line = `SUMMARY;A=${",".repeat(20000)}`;
    expect(parseIcs(cal(line, "DTSTART:20270105"), TODAY).events).toHaveLength(1);
  });

  it("stops at the cap and says so", () => {
    const event = "BEGIN:VEVENT\nSUMMARY:x\nDTSTART:20270105\nEND:VEVENT\n";
    const r = parseIcs(event.repeat(MAX_ICS_EVENTS + 5), TODAY);
    expect([r.events.length, r.skipped, r.capped]).toEqual([MAX_ICS_EVENTS, 5, true]);
  });
});
