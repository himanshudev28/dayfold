import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("public/sw.js only names files that exist, also after pdf.js was updated", () => {
  const named = readFileSync("public/sw.js", "utf8").match(/(?<=")\/(pdfjs|icons)\/[^"]+(?=")/g) ?? [];
  expect(named).toContain("/pdfjs/wasm/jbig2_nowasm_fallback.js");
  expect(named.filter((path) => !existsSync(`public${path}`))).toEqual([]);
});
