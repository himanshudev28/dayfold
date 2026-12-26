"use client";

import { CORRUPT_KEY, STORAGE_KEY, V2_GOALS_KEY, V2_KEY, BEFORE_RESET_KEY } from "@/lib/persist";

/** Saves the raw stored strings to a file, so nothing depends on the app being able to read them. */
function downloadData() {
  const data: Record<string, string> = {};
  for (const key of [STORAGE_KEY, V2_KEY, V2_GOALS_KEY, CORRUPT_KEY, BEFORE_RESET_KEY]) {
    const value = window.localStorage.getItem(key);
    if (value !== null) data[key] = value;
  }
  // Signed-in planners (and their sync bookkeeping) sit under "<key>:<uid>"
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key?.startsWith(`${STORAGE_KEY}:`)) data[key] = window.localStorage.getItem(key) ?? "";
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "dayfold-data.json";
  link.click();
  URL.revokeObjectURL(url);
}

export default function ErrorScreen({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="dl flex min-h-dvh items-center justify-center bg-[var(--dl-bg)] px-4 text-[var(--dl-ink)]">
      <div className="w-full max-w-[420px] rounded-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-6 shadow-2xl anim-in">
        <h1 className="dl-font-display text-[30px] leading-tight">Something went wrong.</h1>
        <p className="mt-2 text-[13px] text-[var(--dl-ink-2)]">
          Your data is still saved in this browser. Nothing has been removed.
        </p>
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={downloadData}
            className="dl-btn-ghost rounded-full px-4 py-2 text-[13px] font-medium cursor-pointer"
          >
            Download my data
          </button>
          <button
            type="button"
            onClick={reset}
            className="dl-btn-primary rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
