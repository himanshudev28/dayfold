/*
 * The page arrives as the light demo day; the saved planner replaces it once the
 * scripts have run. For someone who chose dark that was a bright flash at every
 * start, so a line in the page itself keeps it dark until their planner is there.
 */

/** Set while the theme is dark, apart from the planner so that one line can read it. */
const DARK_KEY = "dayfold_theme";

/**
 * Runs before the first paint; globals.css does the rest. After 4 seconds the
 * page shows anyway, so scripts that fail cannot leave the screen empty.
 */
export const DARK_START = `try{if(localStorage.getItem("${DARK_KEY}")==="dark"){var d=document.documentElement.dataset;d.start="dark";setTimeout(function(){delete d.start},4000)}}catch(e){}`;

/** The saved planner is on screen: shows the page, and remembers its theme for the next start. */
export function endDarkStart(theme: "light" | "dark") {
  delete document.documentElement.dataset.start;
  try {
    if (theme === "dark") window.localStorage.setItem(DARK_KEY, theme);
    else window.localStorage.removeItem(DARK_KEY);
  } catch {
    // Storage is blocked or full: the next start may show the wrong theme for a moment
  }
}
