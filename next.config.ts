import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import type { NextConfig } from "next";

const EMULATOR = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1";
const DEV = process.env.NODE_ENV === "development";

// signInWithPopup talks to Google through an invisible iframe on the auth domain
const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
const authFrame = !EMULATOR && authDomain ? [`https://${authDomain}`] : [];
const emulators = EMULATOR ? ["http://127.0.0.1:9099", "http://127.0.0.1:8080"] : [];

/**
 * script-src needs 'unsafe-inline': Next puts its page data in inline scripts, and
 * a nonce would make this static page render on every request. No 'unsafe-eval'
 * outside `next dev`, and the only outside script is Google's sign-in loader.
 */
const CSP = [
  ["default-src", "'self'"],
  ["script-src", "'self'", "'unsafe-inline'", "https://apis.google.com", ...(DEV ? ["'unsafe-eval'"] : [])],
  // Motion and the charts set style attributes
  ["style-src", "'self'", "'unsafe-inline'"],
  // Fonts are downloaded at build time by next/font, so none come from outside
  ["font-src", "'self'"],
  // Google account photos
  ["img-src", "'self'", "data:", "blob:", "https://*.googleusercontent.com"],
  [
    "connect-src",
    "'self'",
    "https://identitytoolkit.googleapis.com",
    "https://securetoken.googleapis.com",
    "https://firestore.googleapis.com",
    ...emulators,
  ],
  ["frame-src", "'self'", "https://apis.google.com", ...authFrame, ...emulators.slice(0, 1)],
  ["object-src", "'none'"],
  ["base-uri", "'self'"],
  ["form-action", "'self'"],
  ["frame-ancestors", "'none'"],
]
  .map((directive) => directive.join(" "))
  .join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Anything stricter cuts the link to the Google sign-in popup
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

/** Names one build. An open page compares its own with the one the site sends now. */
const BUILD = randomUUID();
const BUILD_HEADER = { key: "X-Dayfold-Build", value: BUILD };
const ALWAYS_ASK = { key: "Cache-Control", value: "no-cache" };

const publicFiles = ["covers", "family"].flatMap((folder) =>
  readdirSync(`public/${folder}`)
    .filter((name) => !name.startsWith("."))
    .map((name) => `/${folder}/${name}`),
);

/** Code only some visitors need. The service worker stores it once it has been used, not before. */
const EXTRAS: [string, RegExp][] = [
  ["account", /node_modules\/@?firebase\//],
  ["pdf", /node_modules\/pdfjs-dist\//],
];
// The Pages Router's own files and old-browser polyfills: this app never asks for them
const UNUSED = /^static\/chunks\/(pages\/|main-(?!app)|framework-|polyfills-)/;

interface WebpackModule {
  resource?: string;
  modules?: WebpackModule[];
}
const holds = (module: WebpackModule, code: RegExp): boolean =>
  code.test(module.resource ?? "") || Boolean(module.modules?.some((inner) => holds(inner, code)));

/** Writes the list of files public/sw.js stores for offline use. */
class AppFiles {
  constructor(private buildId: string) {}
  // Next does not export webpack's types
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  apply(compiler: any) {
    const { Compilation, sources } = compiler.webpack;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    compiler.hooks.thisCompilation.tap("AppFiles", (compilation: any) => {
      // The last stage: file names have their final hashes
      const at = { name: "AppFiles", stage: Compilation.PROCESS_ASSETS_STAGE_REPORT };
      compilation.hooks.processAssets.tap(at, () => {
        const extras: Record<string, string[]> = { account: [], pdf: [] };
        for (const chunk of compilation.chunks) {
          const modules = [...compilation.chunkGraph.getChunkModulesIterable(chunk)] as WebpackModule[];
          const extra = EXTRAS.find(([, code]) => modules.some((module) => holds(module, code)));
          if (extra) extras[extra[0]].push(...[...chunk.files].map((file: string) => `/_next/${file}`));
        }
        const apart = new Set(Object.values(extras).flat());
        const files = Object.keys(compilation.assets)
          .filter((name) => /^static\/(chunks|css|media)\//.test(name) && !name.endsWith(".map") && !UNUSED.test(name))
          .map((name) => `/_next/${name}`)
          .filter((path) => !apart.has(path));
        const list = JSON.stringify({ files: [...files, ...publicFiles], extras });
        compilation.emitAsset(`static/${this.buildId}/app-files.json`, new sources.RawSource(list));
      });
    });
  }
}

const nextConfig: NextConfig = {
  // Only the signed-in test build sets this (scripts/e2e-signedin.mjs), to leave .next alone
  distDir: process.env.DAYFOLD_DIST_DIR || ".next",
  images: {
    unoptimized: true,
  },
  generateBuildId: () => BUILD,
  webpack(config, { buildId, dev, isServer, webpack }) {
    config.plugins.push(new webpack.DefinePlugin({ "process.env.DAYFOLD_BUILD": JSON.stringify(buildId) }));
    if (!dev && !isServer) config.plugins.push(new AppFiles(buildId));
    return config;
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/", headers: [BUILD_HEADER] },
      { source: "/sw.js", headers: [ALWAYS_ASK] },
      {
        source: "/clear-cache.txt",
        // "cache" only: "storage" or "*" would delete the planner and the PDFs
        headers: [BUILD_HEADER, { key: "Clear-Site-Data", value: '"cache"' }, { key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
