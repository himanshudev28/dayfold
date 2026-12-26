/* Phone alerts. Loaded by the service worker with importScripts("/push-sw.js"). */
/* global self, clients */
const PUSH_VIEWS = { bill: "#money", birthday: "#family", plant: "#family" };

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // unreadable: the plain message below
  }
  // Every push must show something: iPhone cancels a subscription that stays silent
  event.waitUntil(
    self.registration.showNotification(String(data.title || "Dayfold"), {
      body: String(data.body || "You have a reminder. Tap to open your day."),
      icon: "/icons/icon-192.png",
      badge: "/icons/badge.png",
      // The same reminder sent again replaces the first without a second sound
      tag: String(data.id || "dayfold"),
      data: { kind: String(data.kind || "") },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // The address is built here from the kind, never taken from the message
  const kind = event.notification.data?.kind;
  const view = Object.hasOwn(PUSH_VIEWS, kind) ? PUSH_VIEWS[kind] : "#today";
  const url = new URL(`/${view}`, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (!open) return clients.openWindow(url);
      try {
        const focused = await open.focus();
        // Only the part after # changes, so the page does not reload
        if (focused.url !== url) await focused.navigate(url);
      } catch {
        await clients.openWindow(url); // the window is not ours to move
      }
    })(),
  );
});
