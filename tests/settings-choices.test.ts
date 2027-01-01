import { describe, expect, it } from "vitest";
import { backupLine } from "../src/components/settings/backup";
import { hourChoices, hourLabel, hoursAfter, setHours, showCard, showPage, showTile } from "../src/components/settings/changes";
import { centreSquare } from "../src/components/settings/photo";
import { prefsOf, setPref } from "../src/lib/planner-docs";
import { createEmptyState } from "../src/lib/seed";

const empty = () => createEmptyState("2027-01-02");

describe("pages, cards and tiles", () => {
  it("hides and shows a page, keeping what it does not know", () => {
    const start = setPref(empty(), "hiddenPages", ["later-page"]);
    const hidden = showPage(start, "money", false);
    expect(prefsOf(hidden).hiddenPages).toEqual(["later-page", "money"]);
    expect(prefsOf(showPage(hidden, "money", true)).hiddenPages).toEqual(["later-page"]);
  });

  it("never hides Today or Settings", () => {
    const state = showPage(showPage(empty(), "today", false), "settings", false);
    expect(prefsOf(state).hiddenPages).toEqual([]);
  });

  it("switches a card", () => {
    const off = showCard(empty(), "mood", false);
    expect(prefsOf(off).hiddenCards).toEqual(["mood"]);
    expect(prefsOf(showCard(off, "mood", true)).hiddenCards).toEqual([]);
  });

  it("takes the first tile away from all of them, and goes back to no choice", () => {
    const off = showTile(empty(), "steps", false);
    expect(prefsOf(off).tiles).toEqual(["water", "reading", "money", "coming"]);
    expect(prefsOf(showTile(off, "steps", true)).tiles).toBeNull();
  });

  it("can switch every tile off", () => {
    const none = ["water", "steps", "reading", "money", "coming"].reduce((s, id) => showTile(s, id, false), empty());
    expect(prefsOf(none).tiles).toEqual([]);
  });
});

describe("planning hours", () => {
  it("keeps two hours between the ends by moving the other one", () => {
    expect(hoursAfter(540, 1260, "from", 1230)).toEqual({ dayFrom: 1230, dayTo: 1350 });
    expect(hoursAfter(540, 1260, "to", 600)).toEqual({ dayFrom: 480, dayTo: 600 });
    expect(hoursAfter(540, 1260, "from", 1425)).toEqual({ dayFrom: 1320, dayTo: 1440 });
    expect(hoursAfter(540, 1260, "to", 0)).toEqual({ dayFrom: 0, dayTo: 120 });
  });

  it("saves both ends when the new one lies past the old other end", () => {
    const later = setHours(empty(), "from", 22 * 60);
    expect(prefsOf(later)).toMatchObject({ dayFrom: 1320, dayTo: 1440 });
    const early = setHours(later, "to", 5 * 60);
    expect(prefsOf(early)).toMatchObject({ dayFrom: 180, dayTo: 300 });
  });

  it("offers quarter hours, and a stored time that is not one", () => {
    expect(hourChoices(0, 60, 30)).toEqual([0, 15, 30, 45, 60]);
    expect(hourChoices(0, 30, 10)).toEqual([0, 10, 15, 30]);
    expect(hourLabel(1440)).toBe("24:00");
    expect(hourLabel(555)).toBe("09:15");
  });
});

describe("small things", () => {
  it("words the last backup", () => {
    expect(backupLine("")).toBe("No backup saved on this device yet");
    expect(backupLine("2027-01-02")).toMatch(/^Last backup saved on .*2.*2027$/);
  });

  it("cuts the middle square of a picture", () => {
    expect(centreSquare(400, 200)).toEqual({ x: 100, y: 0, side: 200 });
    expect(centreSquare(200, 500)).toEqual({ x: 0, y: 150, side: 200 });
  });
});
