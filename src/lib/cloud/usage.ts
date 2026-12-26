/** A daily count of cloud reads and writes on this device, to stay inside the free plan. */
export const DAILY_LIMIT = 2000;

type Store = Pick<Storage, "getItem" | "setItem">;

export function createUsage(store: Store, key: string, today: () => string) {
  let memory = { day: "", reads: 0, writes: 0 };
  const load = () => {
    try {
      const saved = JSON.parse(store.getItem(key) ?? "null");
      if (saved && typeof saved.reads === "number" && typeof saved.writes === "number") memory = saved;
    } catch {
      // unreadable: keep counting in memory
    }
    if (memory.day !== today()) memory = { day: today(), reads: 0, writes: 0 };
    return memory;
  };
  return {
    get: () => ({ ...load() }),
    add(reads: number, writes: number) {
      const now = load();
      memory = { day: now.day, reads: now.reads + reads, writes: now.writes + writes };
      try {
        store.setItem(key, JSON.stringify(memory));
      } catch {
        // full storage: the in-memory count still applies
      }
    },
    exceeded() {
      const now = load();
      return now.reads + now.writes > DAILY_LIMIT;
    },
  };
}
