/**
 * What the unit tests load in place of "firebase/firestore" (see vitest.config.ts).
 * A plain file and not vi.mock: when two imports of a mocked module run at the same
 * time, vitest can hand the second one the real library.
 */
type Fn = (...args: never[]) => unknown;
// Outside the module, so that it stays when a test loads its modules again
const held = globalThis as { firestoreStandIn?: Record<string, Fn> };

/** Sets the stand-in for this test file. */
export const standInFirestore = (make: () => object) => void (held.firestoreStandIn = make() as Record<string, Fn>);

const call = (name: string) => (...args: unknown[]) => {
  const own = held.firestoreStandIn?.[name] as ((...a: unknown[]) => unknown) | undefined;
  if (!own) throw new Error(`This test's Firestore has no ${name}`);
  return own(...args);
};
export const collection = call("collection");
export const doc = call("doc");
export const getDocsFromServer = call("getDocsFromServer");
export const query = call("query");
export const runTransaction = call("runTransaction");
export const where = call("where");
