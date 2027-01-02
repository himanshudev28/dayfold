"use client";

/* The same download and restore as the account window (components/shell/Account.tsx), at hand here. */

import React, { useEffect, useRef, useState } from "react";
import { Check, Download, HardDriveDownload, Upload } from "lucide-react";
import { CARD, CardHead } from "@/components/shared/Drawers";
import { toKey } from "@/lib/dates";
import { usePlanner } from "@/lib/store";
import { backupLine, lastBackup, recordBackup } from "./backup";
import { NOTE, Problem } from "./controls";

/** Far above any real planner; stops a wrong file from freezing the page. The account window's limit. */
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

export function YourData() {
  const { account, exportData, importData } = usePlanner();
  const owner = account?.uid ?? "guest";
  const [saved, setSaved] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ json: string; file: string } | null>(null);
  const [problem, setProblem] = useState("");
  const [restored, setRestored] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  // Read after the first render: the server has no storage
  useEffect(() => setSaved(lastBackup(owner)), [owner]);
  useEffect(() => {
    // Someone else's file is not for this planner
    setPicked(null);
  }, [owner]);
  useEffect(() => {
    if (picked) cancel.current?.focus();
  }, [picked]);

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportData()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `dayfold-backup-${toKey(new Date())}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setSaved(recordBackup(owner));
  };

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (!file) return;
    setProblem("");
    setRestored(false);
    setPicked(null);
    if (file.size > MAX_IMPORT_BYTES) return setProblem("That file is too large to be a Dayfold backup.");
    try {
      setPicked({ json: await file.text(), file: file.name });
    } catch {
      setProblem("That file could not be read.");
    }
  };

  const done = () => {
    setPicked(null);
    opener.current?.focus();
  };

  const restore = () => {
    const result = importData(picked!.json);
    if (result.ok) setRestored(true);
    else setProblem(result.error ?? "That file could not be restored.");
    done();
  };

  return (
    <section aria-label="Your data" className={CARD}>
      <CardHead icon={HardDriveDownload} tone="violet" title="Your data" sub="Keep a copy of your planner." />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={download} className="dl-btn dl-btn-ghost min-h-11">
          <Download className="h-4 w-4" />
          Download my data
        </button>
        <button ref={opener} type="button" onClick={() => input.current?.click()} className="dl-btn dl-btn-ghost min-h-11">
          <Upload className="h-4 w-4" />
          Restore from file
        </button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          onChange={pick}
          className="hidden"
          data-testid="settings-restore-file"
        />
      </div>
      {picked && (
        <div
          role="group"
          aria-label="Restore from this file?"
          onKeyDown={(e) => e.key === "Escape" && done()}
          className="mt-3 rounded-2xl border-2 border-[var(--dl-line-2)] p-3.5"
        >
          <p className="text-[13px] break-words text-[var(--dl-ink)]">
            This replaces your planner with “{picked.file}”.{account ? " Your online copy changes too." : ""} A backup
            of what you have now is kept first.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button ref={cancel} type="button" onClick={done} className="dl-btn dl-btn-ghost min-h-11">
              Cancel
            </button>
            <button
              type="button"
              onClick={restore}
              className="dl-btn dl-btn-primary min-h-11"
              style={{ background: "var(--dl-fill, #3451e8)" }}
            >
              Restore
            </button>
          </div>
        </div>
      )}
      {restored && (
        <p role="status" className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-[var(--dl-ink)]">
          <Check aria-hidden="true" className="h-4 w-4 text-[var(--dl-mint)]" strokeWidth={2.6} />
          Your planner was restored from the file.
        </p>
      )}
      {problem && <Problem text={problem} />}
      <p className={`mt-3 ${NOTE}`} data-testid="last-backup">
        {saved === null ? " " : `${backupLine(saved)}.`} PDF files are not part of a backup.
      </p>
    </section>
  );
}
