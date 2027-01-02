import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SceneMotif } from "../src/components/scene/SceneBanner";
import { FamilyMotif } from "../src/components/scene/motifs/family";
import { HealthMotif } from "../src/components/scene/motifs/health";
import { MoneyMotif } from "../src/components/scene/motifs/money";
import { PlansMotif } from "../src/components/scene/motifs/plans";
import type { SceneMode } from "../src/lib/types";

const SCENES: SceneMode[] = ["dawn", "day", "dusk", "night"];
const MOTIFS: [string, SceneMotif, number][] = [
  ["plans", PlansMotif, 8],
  ["health", HealthMotif, 12],
  ["money", MoneyMotif, 12],
  ["family", FamilyMotif, 8],
];
const read = (file: string) => readFileSync(new URL(`../src/components/scene/motifs/${file}`, import.meta.url), "utf8");

describe.each(MOTIFS)("%s motif", (name, Motif, count) => {
  const html = renderToStaticMarkup(createElement(Motif, { scene: "day", paused: false }));
  const css = read(`${name}.css`);

  it("keeps the motif's limits and draws the same markup every time", () => {
    expect(html.match(/data-move=/g)).toHaveLength(count);
    expect((html.match(/data-lift/g) ?? []).length).toBeLessThanOrEqual(4);
    expect(html.match(/class="dl-motif-strip"/g)).toHaveLength(1);
    expect(html).not.toMatch(/<filter|filter=|<text|NaN|undefined/);
    expect(renderToStaticMarkup(createElement(Motif, { scene: "day", paused: false }))).toBe(html);
  });

  it("has colours for all four scenes, and every one it uses is set in each", () => {
    const used = new Set([...(html + css).matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]));
    for (const scene of SCENES) {
      const rule = css.match(new RegExp(`\\[data-scene="${scene}"\\] \\{([^}]*)\\}`))?.[1] ?? "";
      const all = rule + (css.match(/\.dl-scene\[data-scene\] \{([^}]*)\}/)?.[1] ?? "");
      // the leaf colours are picked by name in the component
      for (const v of used) expect(all, `${scene} ${v}`).toContain(`${v}:`);
    }
  });

  it("animates only transform and opacity, and stops for reduced motion", () => {
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)].map((m) => m[1]);
    expect(frames.length).toBeGreaterThan(0);
    for (const body of frames)
      for (const [, prop] of body.matchAll(/([a-z-]+)\s*:/g)) expect(["transform", "opacity"]).toContain(prop);
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).not.toContain("will-change");
  });
});
