/**
 * The PDFs themselves, kept in this browser's IndexedDB and never sent anywhere.
 * Each belongs to one owner (guest or a user id), so accounts never share files.
 */

export const DB_NAME = "dayfold_books";
/** Set while a deleted file still waits to be removed, so the next start knows to look. */
export const PENDING_KEY = "dayfold_books_pending";

export interface FileMeta {
  owner: string;
  hash: string;
  size: number;
  /** First page as a small picture. It stays on the device. */
  cover?: string;
  /** Where the reader stopped, and how much had been read then. */
  at?: number;
  readThen?: number;
  removedAt?: number;
}

/** A deleted file can be undone for this long, in whichever tab deleted it. */
export const UNDO_MS = 10_000;
/** How old a mark must be before a page that is starting may remove the file. */
export const STALE_MS = 60_000;

export class StorageError extends Error {}

const FULL = "This device is out of storage, so the book was not saved.";
const BLOCKED = "This browser will not keep files (a private window does that). The book was not saved.";

const keyOf = (owner: string, hash: string) => `${owner}/${hash}`;

const listeners = new Set<() => void>();
export function watchFiles(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("meta");
        request.result.createObjectStore("files");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new StorageError(BLOCKED));
    } catch {
      reject(new StorageError(BLOCKED));
    }
  });
}

/** One transaction over both stores: all of it happens or none of it. */
async function run<T>(mode: IDBTransactionMode, work: (meta: IDBObjectStore, files: IDBObjectStore) => () => T): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(["meta", "files"], mode);
      const failed = () =>
        reject(new StorageError(tx.error?.name === "QuotaExceededError" ? FULL : "The file could not be saved or read on this device."));
      let result: () => T;
      tx.oncomplete = () => resolve(result());
      tx.onabort = failed;
      tx.onerror = failed;
      try {
        result = work(tx.objectStore("meta"), tx.objectStore("files"));
      } catch (error) {
        const name = (error as DOMException).name;
        reject(new StorageError(name === "QuotaExceededError" ? FULL : BLOCKED));
        // Or what was written before the failure would be kept: half a book
        tx.oncomplete = null;
        tx.abort();
      }
    });
  } finally {
    db.close();
    if (mode === "readwrite") listeners.forEach((l) => l());
  }
}

const read = <T>(request: IDBRequest<T>) => () => request.result;

export async function saveFile(meta: FileMeta, blob: Blob) {
  await run("readwrite", (m, f) => {
    f.put(blob, keyOf(meta.owner, meta.hash));
    m.put(meta, keyOf(meta.owner, meta.hash));
    return () => undefined;
  });
}

export const getMeta = (owner: string, hash: string) =>
  run("readonly", (m) => read(m.get(keyOf(owner, hash)) as IDBRequest<FileMeta | undefined>));

export const getFile = (owner: string, hash: string) =>
  run("readonly", (_m, f) => read(f.get(keyOf(owner, hash)) as IDBRequest<Blob | undefined>));

export const listFiles = () => run("readonly", (m) => read(m.getAll() as IDBRequest<FileMeta[]>));

export async function patchMeta(owner: string, hash: string, patch: Partial<FileMeta>) {
  await run("readwrite", (m) => {
    const request = m.get(keyOf(owner, hash));
    request.onsuccess = () => request.result && m.put({ ...request.result, ...patch }, keyOf(owner, hash));
    return () => undefined;
  });
}

async function drop(keys: string[]) {
  await run("readwrite", (m, f) => {
    for (const key of keys) {
      m.delete(key);
      f.delete(key);
    }
    return () => undefined;
  });
}

const flag = (on: boolean) => {
  try {
    if (on) localStorage.setItem(PENDING_KEY, "1");
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // storage is blocked: nothing was saved either
  }
};

/** The book was deleted: its file goes once Undo is no longer offered. */
export async function markRemoved(owner: string, hash: string) {
  flag(true);
  await patchMeta(owner, hash, { removedAt: Date.now() });
}

export const unmarkRemoved = (owner: string, hash: string) => patchMeta(owner, hash, { removedAt: undefined });

/**
 * Removes marked files that are at least `minAge` old, so none that some tab can
 * still undo. A file that a book on screen uses again (a restored backup) is
 * kept and unmarked. Returns how long until the next mark is old enough.
 */
export async function purge(minAge: number, shown: { owner: string; hashes: Set<string> }, only?: { owner: string; hash: string }) {
  let next: number | null = null;
  let waiting = false;
  const gone: string[] = [];
  for (const file of await listFiles()) {
    if (!file.removedAt) continue;
    const age = Date.now() - file.removedAt;
    if (file.owner === shown.owner && shown.hashes.has(file.hash)) await unmarkRemoved(file.owner, file.hash);
    else if (age >= minAge && (!only || (only.owner === file.owner && only.hash === file.hash))) {
      gone.push(keyOf(file.owner, file.hash));
    } else {
      waiting = true;
      if (!only && minAge !== Infinity) next = Math.min(next ?? Infinity, minAge - age);
    }
  }
  if (gone.length) await drop(gone);
  if (!waiting) flag(false);
  return next;
}

export const countFiles = async (owner: string) => (await listFiles()).filter((f) => f.owner === owner && !f.removedAt).length;

/** Signing out: nothing of this user's stays. */
export async function removeOwner(owner: string) {
  await drop((await listFiles()).filter((f) => f.owner === owner).map((f) => keyOf(f.owner, f.hash)));
}

/**
 * "Bring what's on this device" takes the guest's files along; the guest keeps
 * theirs. One that does not fit does not stop the others: returns those left.
 */
export async function copyFiles(from: string, to: string, hashes: string[]) {
  const failed: string[] = [];
  for (const hash of new Set(hashes)) {
    try {
      const [meta, blob] = await Promise.all([getMeta(from, hash), getFile(from, hash)]);
      if (meta && blob && !meta.removedAt) await saveFile({ ...meta, owner: to }, blob);
    } catch {
      failed.push(hash);
    }
  }
  return failed;
}

/** Asks the browser, once, not to clear these files when space runs low. */
export async function keepStorage() {
  try {
    if (localStorage.getItem("dayfold_books_persist_asked")) return;
    localStorage.setItem("dayfold_books_persist_asked", "1");
    await navigator.storage?.persist?.();
  } catch {
    // not offered here
  }
}
