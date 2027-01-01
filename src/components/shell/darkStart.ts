/*
 * The page arrives as the light demo day; the saved planner replaces it once the
 * scripts have run. For someone who chose dark that was a bright flash at every
 * start, so a line in the page itself keeps it dark until their planner is there.
 */

/**
 * This device's copy of the look, apart from the planner so that one line can read
 * it before the planner loads: "dark", "auto" (follow the system) or absent (light).
 */
const DARK_KEY = "dayfold_theme";

/**
 * Runs before the first paint; globals.css does the rest. After 4 seconds the
 * page shows anyway, so scripts that fail cannot leave the screen empty.
 */
export const DARK_START = `try{var v=localStorage.getItem("${DARK_KEY}");if(v==="dark"||v==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches){var d=document.documentElement.dataset;d.start="dark";setTimeout(function(){delete d.start},4000)}}catch(e){}`;

/**
 * The same for someone signed in: the page arrives as the demo, which is not
 * theirs, so it stays hidden until their planner, or the loading view, is there.
 * The key is the signed-in hint of `wasSignedIn` (cloud/auth.ts).
 */
export const ACCOUNT_START = `try{if(localStorage.getItem("dayfold_signed_in")==="1"){var h=document.documentElement.dataset;h.account="";setTimeout(function(){delete h.account},4000)}}catch(e){}`;

/** The stored planner has been read, so the app knows what may be shown. */
export function endAccountStart() {
  delete document.documentElement.dataset.account;
}

/** The saved planner is on screen: shows the page, and remembers its look for the next start. */
export function endDarkStart(theme: "light" | "dark", automatic = false) {
  delete document.documentElement.dataset.start;
  try {
    if (automatic || theme === "dark") window.localStorage.setItem(DARK_KEY, automatic ? "auto" : theme);
    else window.localStorage.removeItem(DARK_KEY);
  } catch {
    // Storage is blocked or full: the next start may show the wrong theme for a moment
  }
}
