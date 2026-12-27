/* Rules for phone-alert devices, and the real sender against the emulator. */
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where, type Firestore } from "firebase/firestore";
import { generateVAPIDKeys } from "web-push";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readConfig, sendDue, type PushConfig } from "../../src/lib/push/server";

const PROJECT = "demo-dayfold-push"; // not shared with the other file: this one clears the data
const PORT = Number(process.env.FIRESTORE_EMULATOR_HOST?.split(":")[1] ?? 8080);
const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 27, 9, 0);
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: PORT },
  });
});
beforeEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const { publicKey: P256DH } = generateVAPIDKeys(); // same shape as a browser's key
const AUTH = Buffer.alloc(16, 7).toString("base64url");
const item = (n: number, at = NOW + n * MIN) => ({ id: `block:${n}`, at, kind: "block", title: `Block ${n}`, body: "Starts soon" });
const device = (uid: string, over: Record<string, unknown> = {}) => {
  const items = (over.items as { at: number }[]) ?? [item(1)];
  return {
    uid, endpoint: `https://fcm.googleapis.com/fcm/send/${uid}`, p256dh: P256DH, auth: AUTH,
    kinds: ["block", "task"], zone: "Asia/Kolkata", items, nextAt: items[0]?.at ?? null, updatedAt: NOW, ...over,
  };
};
const at = (db: Firestore, data: { uid: unknown }, n: number | string = 0) => doc(db, "pushDevices", `${data.uid}_${n}`);
const put = (uid: string, data: ReturnType<typeof device>) => setDoc(at(as(uid), data), data);

describe("rules for pushDevices", () => {
  it("lets the owner create, read, list, update and delete", async () => {
    const data = device("ann");
    const ref = at(as("ann"), data);
    await assertSucceeds(setDoc(ref, data));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(getDocs(query(collection(as("ann"), "pushDevices"), where("uid", "==", "ann"))));
    await assertSucceeds(setDoc(ref, { ...data, items: [], kinds: [], nextAt: null }));
    await assertSucceeds(updateDoc(ref, { updatedAt: NOW + 1 }));
    await assertSucceeds(deleteDoc(ref));
  });

  it("refuses everybody else", async () => {
    const data = device("ann");
    await put("ann", data);
    for (const db of [as("bob"), env.unauthenticatedContext().firestore() as unknown as Firestore]) {
      await assertFails(getDoc(at(db, data)));
      await assertFails(setDoc(at(db, data), data));
      await assertFails(setDoc(at(db, data), { ...data, uid: "bob" }));
      await assertFails(updateDoc(at(db, data), { updatedAt: 1 }));
      await assertFails(deleteDoc(at(db, data)));
      await assertFails(getDocs(collection(db, "pushDevices")));
      await assertFails(getDocs(query(collection(db, "pushDevices"), where("uid", "==", "ann"))));
    }
    await assertFails(getDocs(collection(as("ann"), "pushDevices")));
    // nor may the owner give it away, or make one for somebody else
    await assertFails(updateDoc(at(as("ann"), data), { uid: "bob" }));
    await assertFails(setDoc(at(as("ann"), data), device("bob")));
    await assertFails(setDoc(at(as("ann"), device("bob")), device("bob")));
  });

  it("gives each person five places and no other", async () => {
    const data = device("ann");
    const db = as("ann");
    for (const n of [0, 1, 2, 3, 4]) {
      await assertSucceeds(getDoc(at(db, data, n))); // an empty place may be looked at
      await assertSucceeds(setDoc(at(db, data, n), data));
    }
    expect((await getDocs(query(collection(db, "pushDevices"), where("uid", "==", "ann")))).size).toBe(5);
    for (const n of [5, 10, "00", "-1", "", "0_0", "x"]) {
      await assertFails(setDoc(at(db, data, n), data));
      await assertFails(getDoc(at(db, data, n)));
      await assertFails(deleteDoc(at(db, data, n)));
    }
    for (const id of ["ann", "0", "bob_0", "annx_0", "xann_0", "0".repeat(32)]) {
      await assertFails(setDoc(doc(db, "pushDevices", id), data));
      await assertFails(getDoc(doc(db, "pushDevices", id)));
      await assertFails(deleteDoc(doc(db, "pushDevices", id)));
    }
    // a name that holds pattern signs opens nobody else's place
    await assertFails(setDoc(doc(as(".*"), "pushDevices", "ann_0"), device(".*")));
  });

  it("accepts the largest allowed list and nothing longer", async () => {
    const big = Array.from({ length: 40 }, (_, i) => ({ ...item(i), kind: "birthday", title: "t".repeat(80), body: "₹".repeat(160) }));
    await assertSucceeds(put("ann", device("ann", { items: big })));
    await assertSucceeds(put("ann", device("ann", { items: big, updatedAt: NOW + 1 })));
    await assertFails(put("ann", device("ann", { items: [...big, item(41)] })));
  });

  it("refuses wrong fields, types and sizes", async () => {
    const wrong: Record<string, unknown>[] = [
      { extra: 1 }, { p256dh: "short" }, { p256dh: 1 }, { auth: "x".repeat(23) }, { kinds: "block" }, { kinds: ["other"] },
      { zone: "" }, { zone: "z".repeat(65) }, { zone: "a b" }, { zone: 1 }, { zone: null },
      { items: {} }, { nextAt: "x" }, { updatedAt: "x" }, { updatedAt: null },
    ];
    for (const over of wrong) await assertFails(put("ann", device("ann", over)));
    for (const field of ["endpoint", "p256dh", "auth", "kinds", "zone", "items", "nextAt", "updatedAt"]) {
      const data: Record<string, unknown> = device("ann");
      const ref = at(as("ann"), data as { uid: unknown });
      delete data[field];
      await assertFails(setDoc(ref, data));
    }
  });

  it("accepts every zone name a browser gives", async () => {
    for (const zone of ["UTC", "America/Argentina/Buenos_Aires", "America/Port-au-Prince", "Etc/GMT+12", "z".repeat(64)]) {
      await assertSucceeds(put("ann", device("ann", { zone })));
    }
  });

  it("accepts real push services only", async () => {
    for (const endpoint of [
      "https://web.push.apple.com/QOx", "https://updates.push.services.mozilla.com/wpush/v2/gA",
      "https://wns2-par02p.notify.windows.com/w/?token=BQ%2b", "https://fcm.googleapis.com/fcm/send/a:b",
    ]) await assertSucceeds(put("ann", device("ann", { endpoint })));
    for (const endpoint of [
      "http://fcm.googleapis.com/x", "https://example.com/fcm.googleapis.com/", "https://fcm.googleapis.com.example.com/x",
      "https://fcm.googleapis.com@example.com/x", "https://fcm.googleapis.com:8443/x", "https://fcmxgoogleapis.com/x",
      "https://a.b.notify.windows.com/x", "https://169.254.169.254/x", `https://fcm.googleapis.com/${"x".repeat(2048)}`,
    ]) await assertFails(put("ann", device("ann", { endpoint })));
  });
});

describe("the sender on a real Firestore", () => {
  const vapid = generateVAPIDKeys();
  const config = readConfig({
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
      project_id: PROJECT, client_email: "sender@demo",
      private_key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }),
    }),
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
  }) as PushConfig;

  /** Google and the push services are played here; Firestore is the emulator. */
  const world = (answer: (url: string) => number = () => 201) => {
    const pushed: string[] = [];
    const fake = (async (input: string, init: RequestInit) => {
      if (input.startsWith("https://oauth2.googleapis.com/")) return Response.json({ access_token: "owner" });
      if (input.startsWith("https://firestore.googleapis.com/")) {
        return fetch(input.replace("https://firestore.googleapis.com", `http://127.0.0.1:${PORT}`), init);
      }
      pushed.push(input);
      return new Response(null, { status: answer(input) });
    }) as typeof fetch;
    return { pushed, fake };
  };
  const stored = async (uid: string) => (await getDoc(at(as(uid), device(uid)))).data();

  it("sends what is due once, though two runs overlap, and keeps the rest", async () => {
    const items = [item(-90), item(-20), item(0), item(30)];
    await put("ann", device("ann", { items }));
    await put("bob", device("bob", { items: [item(5)] }));
    await put("cat", device("cat", { items: [], nextAt: null }));
    const { pushed, fake } = world();
    const [one, two] = await Promise.all([sendDue(config, { now: NOW, fetch: fake }), sendDue(config, { now: NOW, fetch: fake })]);
    expect(one.sent + two.sent).toBe(2);
    expect(one.dropped + two.dropped).toBe(1);
    expect(pushed).toEqual([device("ann").endpoint, device("ann").endpoint]);
    expect(await stored("ann")).toEqual(device("ann", { items: [item(30)] }));
    expect(await stored("bob")).toEqual(device("bob", { items: [item(5)] }));
    // and nothing is left for the next run
    expect(await sendDue(config, { now: NOW + MIN, fetch: fake })).toMatchObject({ devices: 0, sent: 0 });
  });

  it("deletes a device that is gone or has an earlier alert key, and carries on with the others", async () => {
    for (const uid of ["ann", "bob", "cat"]) await put(uid, device(uid, { items: [item(-1)] }));
    const { fake } = world((url) => (url.endsWith("ann") ? 410 : url.endsWith("bob") ? 403 : 201));
    expect(await sendDue(config, { now: NOW, fetch: fake })).toEqual({
      devices: 3, sent: 1, retry: 0, dropped: 0, removed: 2, skipped: 0, failed: { 403: 1 },
    });
    for (const uid of ["ann", "bob"]) {
      expect((await getDocs(query(collection(as(uid), "pushDevices"), where("uid", "==", uid)))).size).toBe(0);
    }
    expect(await stored("cat")).toMatchObject({ items: [], nextAt: null });
    expect(await sendDue(config, { now: NOW, fetch: fake })).toMatchObject({ devices: 0 });
  });

  it("tries a failed one again in later runs, sends it once, and gives up after an hour", async () => {
    const items = [item(-10), item(0), item(90)];
    await put("ann", device("ann", { items }));
    await put("bob", device("bob", { items: [item(0)] }));
    let up = false;
    const { pushed, fake } = world((url) => (url.endsWith("ann") && up ? 201 : 503));
    const run = (minutes: number) => sendDue(config, { now: NOW + minutes * MIN, fetch: fake });
    expect(await run(0)).toMatchObject({ sent: 0, retry: 3 });
    expect(await stored("ann")).toEqual(device("ann", { items }));
    up = true;
    expect(await run(15)).toMatchObject({ sent: 2, retry: 1 });
    expect(await stored("ann")).toEqual(device("ann", { items: [item(90)] }));
    expect(await run(30)).toMatchObject({ devices: 1, sent: 0, retry: 1 });
    pushed.length = 0;
    expect(await run(61)).toMatchObject({ devices: 1, sent: 0, retry: 0, dropped: 1 });
    expect(await run(62)).toMatchObject({ devices: 0 });
    expect(pushed).toEqual([]);
  });

  it("does not delete a phone that took the place of the one that is gone", async () => {
    await put("ann", device("ann", { items: [item(0)] }));
    const next = device("ann", { endpoint: "https://web.push.apple.com/new", items: [item(20)] });
    const { fake } = world(() => 410);
    const meanwhile = (async (url: string, init: RequestInit) => {
      if (url.startsWith("https://fcm.")) await put("ann", next);
      return fake(url, init);
    }) as typeof fetch;
    expect(await sendDue(config, { now: NOW, fetch: meanwhile })).toMatchObject({ removed: 0 });
    expect(await stored("ann")).toEqual(next);
  });
});
