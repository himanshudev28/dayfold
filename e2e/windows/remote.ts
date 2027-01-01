/** Stands in for src/lib/cloud/remote.ts, client.ts and push/device.ts. The server itself is in the test, and is asked every so often for news. */
import type { Docs } from "../../src/lib/cloud/merge";
import type { DocWrite, Remote, ServerDoc } from "../../src/lib/cloud/sync";

declare global {
  interface Window {
    serverAll(): Promise<{ docs: Docs; seen: Record<string, Record<string, number>>; at: Record<string, number> }>;
    /** False when one of these documents is not what was read any more. */
    serverCommit(read: Record<string, number | null>, writes: DocWrite[]): Promise<boolean>;
  }
}

export const getCloud = async () => ({ db: {} });
export const cloudConfigured = () => true;
export const removeThisDevice = async () => true;

const online = () => {
  if (!navigator.onLine) throw Object.assign(new Error("offline"), { code: "unavailable" });
};
const newest = (at: Record<string, number>, folder: string) => {
  const times = Object.keys(at).filter((name) => name.startsWith(`${folder}/`)).map((name) => at[name]);
  return times.length ? Math.max(...times) : null;
};

export const createRemote = async (): Promise<Remote> => ({
  listen(since, on) {
    const known: Record<string, number> = {};
    let live = true;
    let first = true;
    const look = async () => {
      if (!live) return;
      if (navigator.onLine) {
        const { docs, seen, at } = await window.serverAll();
        if (!live) return;
        const news = Object.keys(docs).filter((name) => at[name] !== known[name] && at[name] > (since[name.split("/")[0] as "days"] ?? 0));
        news.forEach((name) => (known[name] = at[name]));
        if (first || news.length) {
          on({
            docs: Object.fromEntries(news.map((name) => [name, docs[name]])),
            seen: Object.fromEntries(news.map((name) => [name, seen[name] ?? {}])),
            // As the real one: nothing about a folder that is empty
            newest: Object.fromEntries((["days", "data"] as const).map((f) => [f, newest(at, f)]).filter(([, n]) => n !== null)),
            synced: true,
          });
        }
        first = false;
      }
      setTimeout(look, 100);
    };
    void look();
    return () => void (live = false);
  },
  async transact(names, build) {
    for (;;) {
      online();
      const { docs, seen, at } = await window.serverAll();
      const found: Record<string, ServerDoc | null> = {};
      for (const name of names) found[name] = docs[name] ? { doc: docs[name], seen: seen[name] ?? {} } : null;
      const writes = build(found).filter((w) => w.changes.length);
      online();
      if (!writes.length || (await window.serverCommit(Object.fromEntries(names.map((n) => [n, at[n] ?? null])), writes))) return;
    }
  },
  async fetchAll() {
    online();
    const { docs, at } = await window.serverAll();
    return { docs, newest: { days: newest(at, "days"), data: newest(at, "data") } };
  },
});
