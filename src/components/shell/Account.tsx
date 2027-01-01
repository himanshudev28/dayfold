"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download, LogOut, Moon, NotebookPen, Search, Settings, Sun, Upload, UserRound, X } from "lucide-react";
import { AuthError, CloudUser, MAX_NAME, accountName, prepareSignIn } from "@/lib/cloud/auth";
import { cloudConfigured } from "@/lib/cloud/client";
import { formatTimeOfDay, formatDayMonth, toKey } from "@/lib/dates";
import { demoDay } from "@/lib/day";
import { saveWording } from "@/lib/saveStatus";
import { usePlanner } from "@/lib/store";
import { useDialog } from "./useDialog";

type SyncStatus = ReturnType<typeof usePlanner>["syncStatus"];

const DOT: Record<SyncStatus, string | null> = {
  off: null,
  starting: "var(--dl-sky)",
  saved: "var(--dl-mint)",
  saving: "var(--dl-sky)",
  offline: "var(--dl-amber)",
  paused: "var(--dl-amber)",
  error: "var(--dl-coral)",
};

/** The words for where the latest edits are, the same as everywhere else. */
function useSaveWording() {
  const { mode, syncStatus, notice } = usePlanner();
  return saveWording(mode, syncStatus, Boolean(notice));
}

/** Far above any real planner; stops a wrong file from freezing the page. */
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const GHOST = "dl-btn-ghost inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-50";
const PRIMARY = "dl-btn-primary inline-flex items-center justify-center gap-2 rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer disabled:opacity-50";
const PANEL = "relative z-10 w-full max-w-[420px] max-h-[88dvh] overflow-y-auto rounded-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-6 shadow-2xl anim-in";
const TITLE = "dl-font-display text-[25px] leading-tight text-[var(--dl-ink)]";
const BODY = "mt-2 text-[13px] text-[var(--dl-ink-2)]";

const filesNote = (n: number) =>
  `Signing out removes ${n} PDF ${n === 1 ? "file" : "files"} from this device. ${n === 1 ? "It is" : "They are"} not in “Download my data”.`;

/** Photo, or the initial when there is none or it fails to load. */
function Avatar({ user, size }: { user: CloudUser; size: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.42, background: "var(--dl-primary)" }}
    >
      {user.photo && failed !== user.photo ? (
        <img
          src={user.photo}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(user.photo)}
          className="h-full w-full object-cover"
        />
      ) : (
        accountName(user).charAt(0).toUpperCase()
      )}
    </span>
  );
}

/** The person icon or photo, with the sync dot. */
export function AccountGlyph({ size = 30 }: { size?: number }) {
  const { account, syncStatus } = usePlanner();
  const dot = account || syncStatus !== "off" ? DOT[syncStatus] : null;
  return (
    <span className="relative flex items-center justify-center">
      {account ? <Avatar user={account} size={size} /> : <UserRound className="h-[19px] w-[19px]" strokeWidth={1.8} />}
      {dot && (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--dl-surface)]"
          style={{ background: dot }}
        />
      )}
    </span>
  );
}

export function useAccountLabel() {
  const { account } = usePlanner();
  const saved = useSaveWording();
  return account ? `Account: ${accountName(account)}. ${saved}` : "Account and sign in";
}

function Backdrop({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      aria-label="Close"
      tabIndex={-1}
      onClick={onClick}
      className="absolute inset-0 bg-[#0e1530]/45 backdrop-blur-md"
    />
  );
}

/** Asks for the name when Google has none, and changes it later. */
function NameForm({ user, onDone, canCancel }: { user: CloudUser; onDone: () => void; canCancel: boolean }) {
  const { saveName } = usePlanner();
  const [name, setName] = useState(user.name);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || state === "busy") return;
    setState("busy");
    try {
      await saveName(name);
      onDone();
    } catch {
      setState("failed");
    }
  };
  return (
    <form onSubmit={save} className="mt-4">
      <label htmlFor="account-name" className="text-[13px] font-semibold text-[var(--dl-ink)]">
        What should we call you?
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="account-name"
          data-autofocus
          autoComplete="name"
          maxLength={MAX_NAME}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          className="min-w-0 flex-1 rounded-xl border border-[var(--dl-line-2)] bg-[var(--dl-surface)] px-3 py-2 text-[14px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)]"
        />
        <button type="submit" disabled={!name.trim() || state === "busy"} className={PRIMARY}>
          {state === "busy" ? "Saving…" : "Save"}
        </button>
        {canCancel && (
          <button type="button" onClick={onDone} className={GHOST}>
            Cancel
          </button>
        )}
      </div>
      {state === "failed" && (
        <p role="alert" className="mt-1.5 text-[12.5px] font-semibold text-[var(--dl-coral)]">
          Your name could not be saved. Check the connection and try again.
        </p>
      )}
    </form>
  );
}

export function AccountPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <Panel onClose={onClose} />;
}

type View = { name: "main" } | { name: "restore"; json: string; file: string } | { name: "unsaved"; pending: number };

function Panel({ onClose }: { onClose: () => void }) {
  const {
    account,
    syncStatus,
    syncMessage,
    lastSyncedAt,
    pendingCount,
    firstSignIn,
    signIn,
    signOut,
    exportData,
    importData,
  } = usePlanner();
  const saved = useSaveWording();
  const [view, setView] = useState<View>({ name: "main" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState(false);
  const askName = account !== null && (renaming || !account.name);
  const back = () => setView({ name: "main" });
  // The first sign-in question takes over the keyboard while it is up
  const ref = useDialog<HTMLDivElement>(
    !firstSignIn,
    view.name === "main" ? onClose : back,
    `${view.name}-${account ? "in" : "out"}-${askName}`
  );
  const configured = cloudConfigured();
  const [fileCount, setFileCount] = useState(0);
  const uid = account?.uid;

  useEffect(() => {
    if (!uid) return setFileCount(0);
    void import("@/lib/books/db").then((db) => db.countFiles(uid)).then(setFileCount, () => setFileCount(0));
  }, [uid]);

  useEffect(() => {
    if (!account) prepareSignIn();
  }, [account]);

  const startSignIn = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await signIn();
    } catch (error) {
      setMessage({
        text: error instanceof AuthError ? error.message : "Sign-in did not work. Please try again.",
        bad: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const leave = async (force: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await signOut(force);
      // Nothing of theirs stays on this device, their PDFs included
      if (result.ok && uid) await import("@/lib/books/db").then((db) => db.removeOwner(uid)).catch(() => {});
      if (result.ok) back();
      else setView({ name: "unsaved", pending: result.pending });
    } catch {
      setMessage({ text: "Sign-out did not work. Please try again.", bad: true });
      back();
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportData()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `dayfold-backup-${toKey(new Date())}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const pickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (!file) return;
    setMessage(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setMessage({ text: "That file is too large to be a Dayfold backup.", bad: true });
      return;
    }
    try {
      setView({ name: "restore", json: await file.text(), file: file.name });
    } catch {
      setMessage({ text: "That file could not be read.", bad: true });
    }
  };

  const restore = (json: string) => {
    const result = importData(json);
    setMessage(
      result.ok
        ? { text: "Your planner was restored from the file.", bad: false }
        : { text: result.error ?? "That file could not be restored.", bad: true }
    );
    back();
  };

  const synced = lastSyncedAt
    ? `${formatDayMonth(toKey(new Date(lastSyncedAt)))}, ${formatTimeOfDay(new Date(lastSyncedAt))}`
    : "Not yet";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-4">
      <Backdrop onClick={onClose} />
      <div
        ref={ref}
        role={view.name === "unsaved" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby="account-title"
        className={PANEL}
      >
        {view.name === "restore" ? (
          <>
            <h2 id="account-title" className={TITLE}>
              Restore from this file?
            </h2>
            <p className={`${BODY} break-words`}>
              This replaces your planner with “{view.file}”.
              {account ? " Your online copy changes too." : ""} A backup of what you have now is kept first.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button type="button" data-autofocus onClick={back} className={GHOST}>
                Cancel
              </button>
              <button type="button" onClick={() => restore(view.json)} className={PRIMARY}>
                Restore
              </button>
            </div>
          </>
        ) : view.name === "unsaved" ? (
          <>
            <h2 id="account-title" className={TITLE}>
              Some changes are not saved online
            </h2>
            <p className={BODY}>
              {view.pending > 0
                ? `${view.pending} ${view.pending === 1 ? "change is" : "changes are"} only on this device.`
                : "The latest changes may only be on this device."}{" "}
              Signing out now removes them.{fileCount > 0 && ` ${filesNote(fileCount)}`}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
              <button type="button" disabled={busy} onClick={() => leave(true)} className={GHOST}>
                Sign out anyway
              </button>
              <button type="button" data-autofocus disabled={busy} onClick={back} className={PRIMARY}>
                Stay signed in
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {account && <Avatar user={account} size={44} />}
                <div className="min-w-0">
                  <h2 id="account-title" className={`${TITLE} break-words`}>
                    {account?.name || "Your account"}
                  </h2>
                  {account && <p className="truncate text-[12px] text-[var(--dl-ink-3)]">{account.email}</p>}
                  {account && !askName && (
                    <button
                      type="button"
                      onClick={() => setRenaming(true)}
                      className="mt-0.5 cursor-pointer text-[12px] font-semibold text-[var(--dl-primary)] hover:underline"
                    >
                      Change name
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close account"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {account && askName && <NameForm key={account.uid} user={account} canCancel={Boolean(account.name)} onDone={() => setRenaming(false)} />}

            {account ? (
              <dl className="mt-4 space-y-2 rounded-2xl bg-[var(--dl-surface-2)] p-3.5 text-[12.5px]">
                <div className="flex items-start gap-2" role="status">
                  <dt className="sr-only">Sync status</dt>
                  <span
                    aria-hidden="true"
                    className="mt-1 h-2 w-2 shrink-0 rounded-full"
                    style={{ background: DOT[syncStatus] ?? "var(--dl-line-2)" }}
                  />
                  <dd className="font-semibold text-[var(--dl-ink)]">{saved}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--dl-ink-3)]">Last synced</dt>
                  <dd className="text-[var(--dl-ink)]">{synced}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--dl-ink-3)]">Waiting to be sent</dt>
                  <dd className="text-[var(--dl-ink)] tabular-nums">
                    {pendingCount} {pendingCount === 1 ? "change" : "changes"}
                  </dd>
                </div>
              </dl>
            ) : (
              <>
                <p role="status" className="mt-3 text-[13px] font-semibold text-[var(--dl-ink)]">
                  {saved}
                </p>
                <p className={BODY}>
                  {configured
                    ? "Sign in to have the same planner on every device. It still works offline. Without signing in, everything stays in this browser."
                    : "Sign-in is not set up in this copy. Everything stays in this browser."}
                </p>
              </>
            )}

            {syncMessage && <p className={BODY}>{syncMessage}</p>}
            {message && (
              <p
                role={message.bad ? "alert" : "status"}
                className="mt-2 text-[13px] font-semibold"
                style={{ color: message.bad ? "var(--dl-coral)" : "var(--dl-mint)" }}
              >
                {message.text}
              </p>
            )}

            {!account && configured && (
              <button type="button" data-autofocus disabled={busy} onClick={startSignIn} className={`${PRIMARY} mt-4 w-full`}>
                {busy ? "Waiting for Google…" : "Continue with Google"}
              </button>
            )}

            <div className="mt-4 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
              <button type="button" onClick={download} className={GHOST}>
                <Download className="h-4 w-4" />
                Download my data
              </button>
              <button type="button" onClick={() => fileRef.current?.click()} className={GHOST}>
                <Upload className="h-4 w-4" />
                Restore from file
              </button>
              <input ref={fileRef} type="file" accept="application/json,.json" onChange={pickFile} className="hidden" />
            </div>

            {account && fileCount > 0 && <p className={BODY}>{filesNote(fileCount)}</p>}
            {account && (
              <button type="button" disabled={busy} onClick={() => leave(false)} className={`${GHOST} mt-2 w-full`}>
                <LogOut className="h-4 w-4" />
                {busy ? "Signing out…" : "Sign out"}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Asked once, when the account has no planner online yet. Nothing is uploaded before an answer. */
export function FirstSignInDialog() {
  const { firstSignIn } = usePlanner();
  // A component of its own, so the next person's question starts clean
  return firstSignIn ? <FirstQuestion /> : null;
}

function FirstQuestion() {
  const { chooseFirstSignIn, signOut, account, state } = usePlanner();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Titles whose PDF did not fit; choosing again then goes ahead without them. */
  const [left, setLeft] = useState<string[]>([]);
  // What is on screen before the answer is this device's guest planner
  const samples = demoDay(state) !== null;
  const choose = async (choice: "bring" | "fresh") => {
    setBusy(true);
    setFailed(false);
    await chooseFirstSignIn(choice);
    // An answer that went through has closed this question
    setFailed(true);
    setBusy(false);
  };
  /** The PDFs on this device's shelf go along with the planner. */
  const bringAll = async () => {
    setBusy(true);
    const books = state.books.filter((b) => b.fileHash);
    if (account && books.length && !left.length) {
      const hashes = books.map((b) => b.fileHash!);
      const missing = await import("@/lib/books/db")
        .then((db) => db.copyFiles("guest", account.uid, hashes))
        .catch(() => hashes);
      if (missing.length) {
        setLeft(books.filter((b) => missing.includes(b.fileHash!)).map((b) => b.title));
        return setBusy(false);
      }
    }
    await choose("bring");
  };
  const notNow = () => {
    if (!busy) void signOut(true);
  };
  const ref = useDialog<HTMLDivElement>(true, notNow);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-4">
      {/* No click-away: this needs an answer */}
      <div aria-hidden="true" className="absolute inset-0 bg-[#0e1530]/45 backdrop-blur-md" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-title"
        aria-describedby="first-body"
        className={PANEL}
      >
        <h2 id="first-title" className={TITLE}>
          Start your online planner
        </h2>
        <p id="first-body" className={BODY}>
          This account has nothing saved yet. Bring the planner that is on this device, or start with an empty one.
        </p>
        {left.length > 0 && (
          <p role="alert" className="mt-2 text-[13px] font-semibold text-[var(--dl-coral)]">
            {left.length === 1 ? "This PDF" : "These PDFs"} could not be copied, perhaps for lack of space:{" "}
            {left.join(", ")}. {left.length === 1 ? "It stays" : "They stay"} in this browser&apos;s guest planner.
          </p>
        )}
        {failed && (
          <p role="alert" className="mt-2 text-[13px] font-semibold text-[var(--dl-coral)]">
            Your planner could not be started. Check the connection and this browser&apos;s free space, then choose again.
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            data-autofocus
            disabled={busy}
            onClick={() => void choose("fresh")}
            className={`${PRIMARY} min-h-11`}
          >
            Start empty
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void bringAll()}
            aria-describedby={samples ? "first-samples" : undefined}
            className={`${GHOST} min-h-11`}
          >
            {left.length ? "Bring the planner anyway" : <>Bring what&apos;s on this device</>}
          </button>
          {samples && (
            <p id="first-samples" className="text-center text-[12px] text-[var(--dl-ink-2)]">
              This includes the sample items.
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={notNow}
            className="min-h-11 cursor-pointer text-[12px] font-medium text-[var(--dl-ink-3)] hover:text-[var(--dl-ink)]"
          >
            Not now, sign out
          </button>
        </div>
      </div>
    </div>
  );
}

/** Phones have no rail: everything it offers beyond the views lives here. */
export function MoreSheet({
  open,
  onClose,
  onAccount,
}: {
  open: boolean;
  onClose: () => void;
  onAccount: () => void;
}) {
  const { account, state, setCommandOpen, toggleTheme, setNotesDrawerOpen, setActiveView } = usePlanner();
  const ref = useDialog<HTMLDivElement>(open, onClose);
  const then = (run: () => void) => () => {
    onClose();
    run();
  };
  const items = [
    { label: account ? "Account" : "Account and sign in", icon: <AccountGlyph size={24} />, run: onAccount },
    { label: "Search", icon: <Search className="h-[18px] w-[18px]" />, run: () => setCommandOpen(true) },
    {
      label: state.theme === "light" ? "Dark mode" : "Light mode",
      icon: state.theme === "light" ? <Moon className="h-[18px] w-[18px]" /> : <Sun className="h-[18px] w-[18px]" />,
      run: toggleTheme,
    },
    { label: "Day notes", icon: <NotebookPen className="h-[18px] w-[18px]" />, run: () => setNotesDrawerOpen(true) },
    { label: "Settings", icon: <Settings className="h-[18px] w-[18px]" />, run: () => setActiveView("settings") },
  ];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end md:hidden">
          <motion.button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#0e1530]/40 backdrop-blur-xs"
          />
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label="More"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="relative z-10 w-full rounded-t-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-3 pb-[calc(12px+env(safe-area-inset-bottom))] shadow-2xl"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={then(item.run)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left text-[14px] font-medium text-[var(--dl-ink)] hover:bg-[var(--dl-surface-2)]"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--dl-surface-2)] text-[var(--dl-ink-2)]">
                  {item.icon}
                </span>
                {item.label}
              </button>
            ))}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
