import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { VIEW_LOADERS } from "@/components/views/loaders";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root));
const app = manifest();

/** Width, height and colour type from a PNG header. */
function png(src: string) {
  const file = read(`public${src}`);
  expect(file.subarray(1, 4).toString("latin1")).toBe("PNG");
  return { size: `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`, alpha: file[25] === 4 || file[25] === 6 };
}

describe("app manifest", () => {
  it("installs as Dayfold in its own window", () => {
    expect(app).toMatchObject({
      id: "/",
      name: "Dayfold",
      short_name: "Dayfold",
      start_url: "/",
      scope: "/",
      display: "standalone",
    });
  });

  it("uses the background colours of globals.css", () => {
    const [light, dark] = [...read("src/app/globals.css").toString().matchAll(/--dl-bg:\s*(#\w+)/g)].map((m) => m[1]);
    expect(app.theme_color).toBe(light);
    expect(app.background_color).toBe(light);
    const layout = read("src/app/layout.tsx").toString();
    expect(layout).toContain(`light)", color: "${light}"`);
    expect(layout).toContain(`dark)", color: "${dark}"`);
  });

  it("has every icon at its stated size", () => {
    const icons = [...app.icons!, ...app.shortcuts!.flatMap((s) => s.icons!)];
    expect(icons).toHaveLength(8);
    for (const icon of icons) expect(png(icon.src).size, icon.src).toBe(icon.sizes);
    const sizes = (purpose?: string) => app.icons!.filter((i) => i.purpose === purpose).map((i) => i.sizes);
    expect(sizes()).toEqual(["192x192", "512x512"]);
    expect(sizes("maskable")).toEqual(["512x512"]);
  });

  it("fills the maskable and Apple icons, and leaves the badge see-through", () => {
    expect(png("/icons/maskable-512.png").alpha).toBe(false);
    expect(png("/icons/apple-touch-icon.png")).toEqual({ size: "180x180", alpha: false });
    expect(png("/icons/badge.png").alpha).toBe(true);
  });

  it("links only icons that exist from the page head", () => {
    const linked = [...read("src/app/layout.tsx").toString().matchAll(/"(\/icons\/[^"]+)"/g)].map((m) => m[1]);
    expect(linked).toHaveLength(3);
    for (const src of linked) expect(existsSync(new URL(`public${src}`, root)), src).toBe(true);
    expect(png("/icons/icon-32.png").size).toBe("32x32");
  });

  it("points shortcuts at real views", () => {
    const views = ["today", ...Object.keys(VIEW_LOADERS)];
    expect(app.shortcuts!.map((s) => s.url)).toEqual(["/#today", "/#calendar", "/#money", "/#settings"]);
    for (const { url } of app.shortcuts!) expect(views, url).toContain(url.slice(2));
  });
});
