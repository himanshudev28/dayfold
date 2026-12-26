# Before and after a release

Dayfold keeps a copy of itself on each device, so it opens offline. A small program in the browser does this,
the service worker (`public/sw.js`). It stays on people's devices after a release, so follow these rules.

## Before a release

- **If `firestore.rules` changed, publish it first.** In the Firebase console, open **Firestore Database**, then
  **Rules**, paste the whole file and press **Publish**. Vercel does not do this for you. A release that needs new
  rules cannot save people's changes until they are there.

## Going back to an older release

- To a release **with** `public/sw.js`: go back as usual. People get the older version at their next visit.
- To a release from **before** `public/sw.js`: **never do this directly.** Switch the service worker off first, as
  below. Otherwise some people can keep seeing the version you took back.

## Switch the service worker off for everybody

Do this if the app shows an old or broken version and a normal release does not fix it.

1. In the project folder, run `cp scripts/sw-off.js public/sw.js`.
2. Commit it and release it as usual.
3. Open `/sw.js` on the live site. It must begin with "Switches the service worker off".
4. Leave this file in place. Each device is cleaned at its next visit online, so somebody who comes back after
   months needs it too.

To go back further, to a release from before `public/sw.js`, add this file as `public/sw.js` there too.

What people notice:

- Plans, books and sign-in stay.
- Dayfold no longer opens offline.
- Phone alerts stop, and must be turned on again later.
- A tab that was already open may need one refresh.

To switch it on again, bring back the old text of `public/sw.js` from git and release.
