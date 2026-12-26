/**
 * Switches the service worker off for everybody. Not used until its text replaces
 * public/sw.js in a release; docs/RELEASE.md says how. The browser finds it by itself
 * at the next visit. It removes the stored app files, never plans, books or sign-in.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      try {
        const ours = (await caches.keys()).filter((name) => name.startsWith("dayfold-"));
        await Promise.all(ours.map((name) => caches.delete(name)));
      } finally {
        // Open pages are not reloaded: a page that registers it again would then never stop reloading
        await self.registration.unregister();
      }
    })(),
  ),
);
