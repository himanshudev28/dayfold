/**
 * The second production build, for signed-in browser tests (e2e/signedin-helpers.ts).
 *   node scripts/e2e-signedin.mjs build    build into scratch/.next-signedin
 *   node scripts/e2e-signedin.mjs serve    build, then serve on port 3227
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const PORT = "3227";
const env = {
  ...process.env,
  // A dot folder under scratch/: ignored by git, eslint and the type check, and no other build clears it
  DAYFOLD_DIST_DIR: "scratch/.next-signedin",
  // Empty beats .env.local, so this build has no Firebase and trusts the seeded copy
  NEXT_PUBLIC_FIREBASE_API_KEY: "",
  NEXT_PUBLIC_FIREBASE_EMULATOR: "",
};
const next = (...args) => spawnSync("npx", ["--no-install", "next", ...args], { stdio: "inherit", env }).status ?? 1;

async function build() {
  // `next build` points these two at whichever folder it builds into; put them back
  const kept = ["tsconfig.json", "next-env.d.ts"].flatMap((file) => {
    try {
      return [[file, readFileSync(file, "utf8")]];
    } catch {
      return [];
    }
  });
  const restore = () => kept.forEach(([file, text]) => readFileSync(file, "utf8") !== text && writeFileSync(file, text));
  // Ctrl+C, a stopped task or a closed terminal: staying alive until `next` ends lets the files be restored
  let stopped = false;
  const wait = () => (stopped = true);
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  signals.forEach((signal) => process.on(signal, wait));
  try {
    const status = next("build");
    // A signal that came during the build is only delivered once this script yields
    await new Promise((done) => setTimeout(done, 20));
    return stopped ? 1 : status;
  } finally {
    restore();
    signals.forEach((signal) => process.off(signal, wait));
  }
}

const mode = process.argv[2];
if (mode !== "build" && mode !== "serve") {
  console.error("usage: node scripts/e2e-signedin.mjs build|serve");
  process.exit(2);
}
const status = await build();
process.exit(status || (mode === "serve" ? next("start", "-p", PORT) : 0));
