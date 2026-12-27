import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "firebase/firestore": fileURLToPath(new URL("./tests/helpers/firestore.ts", import.meta.url)),
    },
  },
  test: { include: ["tests/**/*.test.ts"], exclude: ["tests/rules/**"] },
  css: { postcss: {} },
});
