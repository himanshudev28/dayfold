import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DARK_DIM, SCENE_SHADE, SHADE_ALPHA, SceneBanner } from "../src/components/scene/SceneBanner";
import { CalendarMotif } from "../src/components/scene/motifs/calendar";
import { PALETTES } from "../src/components/scene/palettes";
import type { SceneMode } from "../src/lib/types";

type RGB = [number, number, number];
const SCENES: SceneMode[] = ["dawn", "day", "dusk", "night"];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const over = (top: RGB, alpha: number, under: RGB): RGB =>
  under.map((c, i) => c + (top[i] - c) * alpha) as RGB;
const luminance = (rgb: RGB) => {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const onWhite = (rgb: RGB) => 1.05 / (luminance(rgb) + 0.05);

/** What the title and line sit on: the colour under the shade, and the dimming in dark. */
const behindText = (scene: SceneMode, dark: boolean, colour: string) => {
  const shaded = over(SCENE_SHADE[scene], SHADE_ALPHA, hex(colour));
  return dark ? over(DARK_DIM.rgb, DARK_DIM.alpha, shaded) : shaded;
};

describe("banner text contrast", () => {
  for (const scene of SCENES) {
    for (const dark of [false, true]) {
      it(`${scene}, ${dark ? "dark" : "light"}: white is at least 4.5:1`, () => {
        const { sky, hills, cloud, sunLayers } = PALETTES[scene];
        const [top, bottom] = sky.map(hex);
        // the whole gradient, then everything the frame can draw under the shade
        const gradient = [0, 0.25, 0.5, 0.75, 1].map(
          (t) => "#" + top.map((c, i) => Math.round(c + (bottom[i] - c) * t).toString(16).padStart(2, "0")).join(""),
        );
        const ratios = [...gradient, ...hills, cloud, ...sunLayers].map((c) => onWhite(behindText(scene, dark, c)));
        expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

const render = (scene: SceneMode) =>
  renderToStaticMarkup(
    createElement(SceneBanner, { scene, title: "January", line: "A line", control: "x", motif: CalendarMotif }),
  );

describe("banner markup", () => {
  it("has one h1, hidden art, and the same output every time", () => {
    const html = render("day");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('aria-hidden="true"');
    expect(render("day")).toBe(html);
  });

  it("marks the two kites that would meet the words on a mid-width banner", () => {
    expect(render("day").match(/data-far/g)).toHaveLength(2);
  });

  it("without a forced scene, draws the server's fixed time (day)", () => {
    const html = renderToStaticMarkup(createElement(SceneBanner, { title: "t", motif: CalendarMotif }));
    expect(html).toContain('data-scene="day"');
  });

  it.each(SCENES)("%s keeps the motif inside its limits", (scene) => {
    const html = render(scene);
    const movers = html.match(/class="dl-calendar-(kite|tail|cloth)"/g) ?? [];
    expect(movers.length).toBeLessThanOrEqual(12);
    expect((html.match(/data-lift/g) ?? []).length).toBeLessThanOrEqual(4);
    expect(html).not.toMatch(/<filter|filter=|NaN|undefined/);
  });
});
