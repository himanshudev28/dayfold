import { describe, expect, it } from "vitest";
import { ACCENTS, DEFAULT_PREFS, MAX_PHOTO, readPrefs, writePrefs } from "../src/lib/prefs";

const PHOTO = "data:image/webp;base64,UklGRg==";

describe("reading data/prefs", () => {
  it("gives the defaults for nothing and for rubbish", () => {
    for (const doc of [undefined, null, 4, "x", [], {}, { set: 3 }, { set: [] }]) {
      expect(readPrefs(doc)).toEqual(DEFAULT_PREFS);
    }
    expect(DEFAULT_PREFS).toMatchObject({ dayFrom: 540, dayTo: 1260, weekStart: 1, lead: 45, accent: "blue" });
  });

  it("drops each wrong value on its own", () => {
    const set = {
      look: "sepia", accent: "toString", dayFrom: -1, dayTo: "21:00", weekStart: 3, lead: 30,
      hiddenPages: "money", hiddenCards: [1, "week", "week"], name: "  ", photo: "https://example.com/a.png",
    };
    expect(readPrefs({ set })).toEqual({ ...DEFAULT_PREFS, hiddenCards: ["week"] });
  });

  it("never hides Today or Settings, and keeps pages it does not know", () => {
    expect(readPrefs({ set: { hiddenPages: ["today", "money", "settings", "practice"] } }).hiddenPages).toEqual([
      "money", "practice",
    ]);
    expect(writePrefs({}, { hiddenPages: ["today", "library"] }).set.hiddenPages).toEqual(["library"]);
  });

  it("falls back to the usual hours when they leave no day", () => {
    expect(readPrefs({ set: { dayFrom: 1300 } })).toMatchObject({ dayFrom: 540, dayTo: 1260 });
    expect(readPrefs({ set: { dayFrom: 360, dayTo: 1440 } })).toMatchObject({ dayFrom: 360, dayTo: 1440 });
  });

  it("takes only a small data: picture", () => {
    expect(readPrefs({ set: { photo: PHOTO } }).photo).toBe(PHOTO);
    expect(readPrefs({ set: { photo: "" } }).photo).toBe("");
    for (const photo of ["data:image/svg+xml;base64,AAAA", `data:image/png;base64,${"A".repeat(MAX_PHOTO)}`, "javascript:1"]) {
      expect(readPrefs({ set: { photo } }).photo).toBeUndefined();
    }
  });
});

describe("writing data/prefs", () => {
  const later = { kept: 1, set: { accent: "sunset", look: "dark", glow: { a: 1 } }, lists: { themes: [1] } };

  it("keeps keys and values a later version added", () => {
    const out = writePrefs(later, { weekStart: 0 });
    expect(out).toEqual({ kept: 1, set: { ...later.set, weekStart: 0 }, lists: later.lists });
    expect(later.set).not.toHaveProperty("weekStart");
  });

  it("always carries `kept`", () => {
    expect(writePrefs(undefined, {})).toEqual({ kept: 1, set: {}, lists: {} });
  });

  it("changes nothing for a value that is not allowed, and takes a choice back", () => {
    expect(writePrefs(later, { lead: 15 as 45, ...({ glow: 2 } as object) }).set).toEqual(later.set);
    const chosen = writePrefs({}, { name: "  Asha  ", tiles: ["water"], photo: PHOTO });
    expect(chosen.set).toEqual({ name: "Asha", tiles: ["water"], photo: PHOTO });
    expect(writePrefs(chosen, { name: "", tiles: null, photo: undefined }).set).toEqual({});
  });
});

/* WCAG 2 relative luminance and contrast */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/* --dl-bg and --dl-surface in globals.css */
const PAGES = { light: ["#f2f4fa", "#ffffff"], dark: ["#0b0f1e", "#141a2e"] };

describe("accents", () => {
  it("has six", () => {
    expect(Object.keys(ACCENTS)).toHaveLength(6);
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
  });

  for (const [id, colors] of Object.entries(ACCENTS)) {
    for (const theme of ["light", "dark"] as const) {
      it(`${id}, ${theme}: text reaches 4.5:1`, () => {
        const c = colors[theme];
        const pairs: [string, string][] = [
          [c.onFill, c.fill], [c.onFill, c.fillHover], [c.primary2, c.soft],
          ...PAGES[theme].flatMap((page): [string, string][] => [[c.primary, page], [c.primary2, page]]),
        ];
        for (const [text, behind] of pairs) {
          expect(contrast(text, behind), `${text} on ${behind}`).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});

describe("what the review found", () => {
  it("keeps the planning hours when a change would leave no day", () => {
    const doc = writePrefs({}, { dayFrom: 360, dayTo: 720 });
    expect(writePrefs(doc, { dayFrom: 780 }).set).toEqual({ dayFrom: 360, dayTo: 720 });
    expect(writePrefs(doc, { dayTo: 300 }).set).toEqual({ dayFrom: 360, dayTo: 720 });
    expect(writePrefs({}, { dayFrom: 1300 }).set).toEqual({});
    expect(readPrefs(writePrefs(doc, { dayFrom: 780, dayTo: 900 })).dayFrom).toBe(780);
  });

  it("never cuts an emoji in half", () => {
    expect(writePrefs({}, { name: "a".repeat(59) + "\u{1F600}b" }).set.name).toBe("a".repeat(59) + "\u{1F600}");
  });
});
