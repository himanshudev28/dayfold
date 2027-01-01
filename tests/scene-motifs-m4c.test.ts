import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SceneBanner } from "../src/components/scene/SceneBanner";
import { JournalMotif } from "../src/components/scene/motifs/journal";
import { LibraryMotif } from "../src/components/scene/motifs/library";
import { PracticeMotif } from "../src/components/scene/motifs/practice";
import { SettingsMotif } from "../src/components/scene/motifs/settings";
import type { SceneMode } from "../src/lib/types";

const SCENES: SceneMode[] = ["dawn", "day", "dusk", "night"];
const MOTIFS = { library: LibraryMotif, journal: JournalMotif, settings: SettingsMotif, practice: PracticeMotif };

describe.each(Object.entries(MOTIFS))("%s motif", (name, motif) => {
  const render = (scene: SceneMode) =>
    renderToStaticMarkup(createElement(SceneBanner, { scene, title: "t", motif }));
  const css = readFileSync(`src/components/scene/motifs/${name}.css`, "utf8");

  it.each(SCENES)("%s stays inside the contract", (scene) => {
    const html = render(scene);
    const parts = html.match(/data-part/g) ?? [];
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.length).toBeLessThanOrEqual(12);
    expect((html.match(/data-lift/g) ?? []).length).toBeLessThanOrEqual(4);
    expect(html).not.toMatch(/<filter|filter=|<text|NaN|undefined/);
    expect(render(scene)).toBe(html);
  });

  it("has colours for the four scenes, stops under reduced motion and animates only transform and opacity", () => {
    for (const scene of SCENES) expect(css).toContain(`data-scene="${scene}"`);
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).not.toMatch(/will-change|blur\(|filter:/);
    const frames = css.match(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*\s*\}/g) ?? [];
    expect(frames.length).toBeGreaterThan(0);
    for (const block of frames) {
      const props = [...block.matchAll(/[{;]\s*([a-z-]+)\s*:/g)].map((m) => m[1]);
      expect(props.filter((p) => p !== "transform" && p !== "opacity")).toEqual([]);
    }
  });
});
