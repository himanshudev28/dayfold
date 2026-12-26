import type { MetadataRoute } from "next";

const shortcut = (view: string, name: string) => ({
  name,
  url: `/#${view}`,
  icons: [{ src: `/icons/shortcut-${view}.png`, sizes: "96x96", type: "image/png" }],
});

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Dayfold",
    short_name: "Dayfold",
    description: "A personal day planner: timeline, top three, focus timer, habits and notes.",
    lang: "en",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // --dl-bg in globals.css
    theme_color: "#f2f4fa",
    background_color: "#f2f4fa",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/badge.png", sizes: "96x96", type: "image/png", purpose: "monochrome" },
    ],
    shortcuts: [
      shortcut("today", "Today"),
      shortcut("calendar", "Calendar"),
      shortcut("money", "Money"),
      shortcut("settings", "Settings"),
    ],
  };
}
