/** The planner documents in Firestore, under users/{uid}. */
import type { DocumentData, Firestore, QuerySnapshot } from "firebase/firestore";
import type { Doc, Docs } from "./merge";
import type { Remote, Seen, ServerDoc } from "./sync";

export async function createRemote(db: Firestore, uid: string): Promise<Remote> {
  const fs = await import("firebase/firestore");
  const names = ["days", "data"] as const;
  const folder = (name: string) => fs.collection(db, "users", uid, name);

  const strip = (data: DocumentData) => {
    const { v, updatedAt, seen, ...doc } = data;
    void v;
    return {
      doc: doc as Doc,
      seen: (seen ?? {}) as Seen,
      at: updatedAt?.toMillis?.() as number | undefined,
    };
  };
  const ref = (name: string) => {
    const [folderName, id] = name.split("/");
    return fs.doc(db, "users", uid, folderName, id);
  };

  return {
    listen(since, on, onError) {
      const answered = new Set<string>();
      let docs: Docs = {};
      let seen: Record<string, Seen> = {};
      let newest: Partial<Record<(typeof names)[number], number>> = {};
      let queued = false;
      let stopped = false;
      /* One change on the server can reach both queries. Firestore raises both in
         one turn, so they are passed on together */
      const pass = () => {
        queued = false;
        if (stopped) return;
        const batch = { docs, seen, newest, synced: answered.size === names.length };
        [docs, seen, newest] = [{}, {}, {}];
        on(batch);
      };
      const stops = names.map((name) => {
        const from = since[name];
        const query =
          from === null
            ? fs.query(folder(name))
            : fs.query(folder(name), fs.where("updatedAt", ">", fs.Timestamp.fromMillis(from)));
        const known = new Map<string, number>();
        return fs.onSnapshot(
          query,
          { includeMetadataChanges: true },
          (snapshot: QuerySnapshot) => {
            const fromServer = !snapshot.metadata.fromCache;
            if (fromServer) answered.add(name);
            for (const change of snapshot.docChanges({ includeMetadataChanges: true })) {
              // Our own writes are not news until the server has them
              if (change.type === "removed" || change.doc.metadata.hasPendingWrites) continue;
              const found = strip(change.doc.data());
              if (found.at === undefined || known.get(change.doc.id) === found.at) continue;
              known.set(change.doc.id, found.at);
              docs[`${name}/${change.doc.id}`] = found.doc;
              seen[`${name}/${change.doc.id}`] = found.seen;
              if (fromServer) newest[name] = Math.max(newest[name] ?? 0, found.at);
            }
            if (!queued) {
              queued = true;
              queueMicrotask(pass);
            }
          },
          onError,
        );
      });
      return () => {
        stopped = true;
        stops.forEach((stop) => stop());
      };
    },

    async transact(wanted, build) {
      await fs.runTransaction(db, async (transaction) => {
        const found = await Promise.all(wanted.map((name) => transaction.get(ref(name))));
        const server: Record<string, ServerDoc | null> = {};
        wanted.forEach((name, i) => {
          const data = found[i].data();
          server[name] = data ? strip(data) : null;
        });
        for (const { doc, changes, seen } of build(server)) {
          if (!changes.length) continue;
          const data: DocumentData = { v: 1, updatedAt: fs.serverTimestamp(), seen };
          const paths = [new fs.FieldPath("v"), new fs.FieldPath("updatedAt"), new fs.FieldPath("seen")];
          for (const { path, value } of changes) {
            let node = data;
            for (const key of path.slice(0, -1)) node = node[key] ??= {};
            node[path[path.length - 1]] = value === undefined ? fs.deleteField() : value;
            paths.push(new fs.FieldPath(path[0], ...path.slice(1)));
          }
          transaction.set(ref(doc), data, { mergeFields: paths });
        }
      });
    },

    async fetchAll() {
      const docs: Docs = {};
      const newest: { days: number | null; data: number | null } = { days: null, data: null };
      for (const name of names) {
        const snapshot = await fs.getDocsFromServer(folder(name));
        snapshot.forEach((found) => {
          const { doc, at } = strip(found.data());
          docs[`${name}/${found.id}`] = doc;
          if (at !== undefined) newest[name] = Math.max(newest[name] ?? 0, at);
        });
      }
      return { docs, newest };
    },
  };
}
