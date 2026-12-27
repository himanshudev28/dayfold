"use client";

import React, { useEffect, useRef, useState } from "react";
import { FileText, Lock } from "lucide-react";
import type { Inspected } from "@/lib/books/pdf";
import { usePlanner } from "@/lib/store";
import { Dialog, GHOST, PRIMARY } from "./Dialog";

const LABEL = "mt-3 block text-[12px] font-semibold text-[var(--dl-ink-2)]";
const NOTE = "mt-3 text-[12px] text-[var(--dl-ink-3)]";

/** Add a PDF, or just a title and author. `dropped` is a file dragged onto the shelf. */
export default function AddBookDialog({ dropped, onClose }: { dropped?: File; onClose: () => void }) {
  const { state, owner, addBook } = usePlanner();
  const [file, setFile] = useState<File>();
  const [found, setFound] = useState<Inspected>();
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState("");
  const [status, setStatus] = useState<"reading" | "want">(
    state.books.some((b) => b.status === "reading") ? "want" : "reading",
  );
  const latest = useRef(0);
  const [saving, setSaving] = useState(false);
  // The file may already be stored: closing now would still add the book
  const close = () => !saving && onClose();

  const look = async (chosen: File, secret?: string) => {
    const run = ++latest.current;
    setBusy(true);
    setError("");
    setFound(undefined);
    setFile(chosen);
    try {
      const { inspect } = await import("@/lib/books/pdf");
      const result = await inspect(chosen, secret);
      if (run !== latest.current) return;
      setFound(result);
      setLocked(false);
      setTitle(result.title);
      setAuthor(result.author);
      setPages(String(result.pages));
    } catch (problem) {
      if (run !== latest.current) return;
      const reason = (problem as { reason?: string }).reason;
      setLocked(reason === "password" || reason === "wrong-password");
      setError(reason ? (problem as Error).message : "The PDF reader could not be loaded. Check the connection and try again.");
      if (reason !== "password" && reason !== "wrong-password") setFile(undefined);
    } finally {
      if (run === latest.current) setBusy(false);
    }
  };

  useEffect(() => {
    if (dropped) void look(dropped);
    // Only the file that opened the window
  }, [dropped]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError("Give the book a title.");
    const count = found ? found.pages : Number(pages);
    if (!Number.isInteger(count) || count < 1 || count > 100000) return setError("How many pages does it have?");
    setBusy(true);
    setSaving(true);
    setError("");
    try {
      if (found) {
        const db = await import("@/lib/books/db");
        const same = state.books.find((b) => b.fileHash === found.hash);
        const here = same && (await db.getMeta(owner, found.hash));
        if (here && !here.removedAt) {
          setError(`This PDF is already on your shelf as “${same.title}”.`);
          setSaving(false);
          return setBusy(false);
        }
        // The file first: a book is only listed once its file is safely stored
        await db.saveFile(
          { owner, hash: found.hash, size: found.size, cover: found.cover },
          new Blob([found.data], { type: "application/pdf" }),
        );
        void db.keepStorage();
        // A book added on another device only needed its file
        if (same) return onClose();
      }
      addBook({
        title,
        author,
        pages: count,
        status,
        ...(found ? { fileHash: found.hash, fileSize: found.size } : {}),
      });
      onClose();
    } catch (problem) {
      setError((problem as Error).message || "The book could not be saved.");
      setBusy(false);
      setSaving(false);
    }
  };

  return (
    <Dialog label="Add a book" onClose={close}>
      <form onSubmit={save} noValidate>
        <label
          className="mt-4 flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-[var(--dl-line-2)] bg-[var(--dl-surface-2)] p-3.5 text-[13px] focus-within:outline-2 focus-within:outline-[var(--dl-primary)]"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const chosen = e.dataTransfer.files[0];
            if (chosen) void look(chosen);
          }}
        >
          <FileText className="h-5 w-5 shrink-0 text-[var(--dl-primary)]" />
          <span className="min-w-0 break-words">{file ? file.name : "Choose a PDF (optional), or drop one here"}</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            aria-label="PDF file"
            // Named as a Tab stop: useDialog passes over file fields otherwise
            tabIndex={0}
            className="sr-only"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = "";
              setPassword("");
              setLocked(false);
              if (chosen) void look(chosen);
            }}
          />
        </label>
        {busy && !found && <p className={NOTE} role="status">Reading the file…</p>}
        {locked && file && (
          <div className="mt-3 flex gap-2">
            <input
              type="password"
              aria-label="PDF password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                void look(file, password);
              }}
              className="dl-input min-w-0 flex-1"
            />
            <button type="button" disabled={busy || !password} onClick={() => look(file, password)} className={GHOST}>
              <Lock className="h-4 w-4" />
              Open
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 text-[13px] font-semibold text-[var(--dl-coral)]">
            {error}
          </p>
        )}

        <label className={LABEL}>
          Title
          <input
            data-autofocus
            className="dl-input mt-1"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className={LABEL}>
          Author
          <input className="dl-input mt-1" value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} />
        </label>
        <label className={LABEL}>
          Pages
          <input
            className="dl-input mt-1"
            inputMode="numeric"
            value={pages}
            readOnly={Boolean(found)}
            onChange={(e) => setPages(e.target.value.replace(/\D/g, ""))}
          />
        </label>

        <div className="mt-4 flex gap-1 rounded-full bg-[var(--dl-surface-2)] p-1" role="group" aria-label="Where it goes">
          {([["reading", "Reading now"], ["want", "The pile"]] as const).map(([id, name]) => (
            <button
              key={id}
              type="button"
              aria-pressed={status === id}
              onClick={() => setStatus(id)}
              className={`h-8 flex-1 cursor-pointer rounded-full text-[12.5px] font-semibold ${
                status === id ? "bg-[var(--dl-surface)] text-[var(--dl-ink)] shadow-sm" : "text-[var(--dl-ink-3)]"
              }`}
            >
              {name}
            </button>
          ))}
        </div>

        <p className={NOTE}>
          Files stay on this device. They are not sent anywhere and are not in “Download my data”.
          {owner !== "guest" && " Signing out removes them from this device."}
        </p>
        <div className="mt-4 flex justify-end gap-2.5">
          <button type="button" disabled={saving} onClick={onClose} className={GHOST}>
            Cancel
          </button>
          <button type="submit" disabled={busy || locked} className={PRIMARY}>
            Add book
          </button>
        </div>
      </form>
    </Dialog>
  );
}
