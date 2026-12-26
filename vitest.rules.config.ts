import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/* Needs the Firestore emulator: run with `npm run test:rules`. */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/rules/**/*.test.ts"], testTimeout: 30000, hookTimeout: 30000 },
  css: { postcss: {} },
});
