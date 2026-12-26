"use client";

import { useEffect, useState } from "react";
import type { FileMeta } from "@/lib/books/db";
import { usePlanner } from "@/lib/store";

export type LocalFile = Partial<FileMeta> & { unreadable?: boolean };

/**
 * This device's copy of a book's file: undefined while looking, null if it is
 * not here, `unreadable` if the browser will not open its storage. A book
 * without a file loads nothing at all. `of` asks about another owner's files.
 */
export function useLocalFile(hash: string | undefined, of?: string) {
  const planner = usePlanner();
  const owner = of ?? planner.owner;
  const [found, setFound] = useState<{ key: string; meta: LocalFile | null }>();
  const key = `${owner}/${hash}`;

  useEffect(() => {
    if (!hash) return;
    let alive = true;
    let stop = () => {};
    void import("@/lib/books/db").then((db) => {
      const look = () =>
        db
          .getMeta(owner, hash)
          .then((meta) => (meta && !meta.removedAt ? meta : null))
          .catch(() => ({ unreadable: true }))
          .then((meta) => alive && setFound({ key: `${owner}/${hash}`, meta }));
      if (!alive) return;
      stop = db.watchFiles(look);
      void look();
    });
    return () => {
      alive = false;
      stop();
    };
  }, [owner, hash]);

  if (!hash) return null;
  return found?.key === key ? found.meta : undefined;
}
