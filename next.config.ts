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

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
