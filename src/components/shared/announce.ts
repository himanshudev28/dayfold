/** Says something to screen readers, politely, without showing anything. */
export function announce(message: string): void {
  let region = document.getElementById("dl-announcer");
  if (!region) {
    region = document.createElement("div");
    region.id = "dl-announcer";
    region.className = "sr-only";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    document.body.appendChild(region);
  }
  // Cleared first so the same words are read again
  region.textContent = "";
  const node = region;
  window.setTimeout(() => (node.textContent = message), 50);
}

export function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}
