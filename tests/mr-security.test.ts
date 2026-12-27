/* New alert keys: the real sender and the real app on one pretend Firestore, with a push service that knows the key of each address. */
import { createECDH, generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { standInFirestore } from "./helpers/firestore";
import { generateVAPIDKeys } from "web-push";
import { readConfig, sendDue, type PushConfig } from "@/lib/push/server";
import { createInitialState } from "@/lib/seed";
import { memory } from "./helpers/cloud";

type Doc = Record<string, unknown>;
const cloud = vi.hoisted(() => ({ docs: {} as Record<string, Doc> }));
vi.mock("../src/lib/cloud/client", () => ({ cloudConfigured: () => true, getCloud: async () => ({ db: {} }) }));
standInFirestore(() => {
  const snap = (id: string) => ({ id, data: () => structuredClone(cloud.docs[id]) });
  return {
    doc: (_db: unknown, _folder: string, id: string) => id,
    collection: () => ({}),
    where: () => ({}),
    query: () => ({}),
    getDocsFromServer: async () => ({ docs: Object.keys(cloud.docs).map(snap) }),
    runTransaction: async (_db: unknown, work: (t: object) => Promise<unknown>) =>
      work({
        get: async (id: string) => snap(id),
        set: (id: string, doc: Doc) => void (cloud.docs[id] = structuredClone(doc)),
        delete: (id: string) => void delete cloud.docs[id],
      }),
  };
});

const NOW = new Date(2026, 11, 28, 7, 0).getTime();
const planner = () => createInitialState("2026-12-28");
const pem = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
type Keys = ReturnType<typeof generateVAPIDKeys>;

/** The key each address was made with. */
let madeWith: Record<string, string>;
let sub: string | null;
const browser = createECDH("prime256v1");
browser.generateKeys();
const subscription = (endpoint: string) => ({
  endpoint,
  toJSON: () => ({ endpoint, keys: { p256dh: browser.getPublicKey("base64url"), auth: Buffer.alloc(16, 5).toString("base64url") } }),
  unsubscribe: async () => {
    sub = null;
    return true;
  },
});
const pushManager = {
  getSubscription: async () => sub && subscription(sub),
  subscribe: async ({ applicationServerKey }: { applicationServerKey: Uint8Array }) => {
    const key = Buffer.from(applicationServerKey).toString("base64url");
    if (sub && madeWith[sub] !== key) throw new DOMException("made with another key", "InvalidStateError");
    if (!sub) madeWith[(sub = `https://fcm.googleapis.com/fcm/send/${Object.keys(madeWith).length + 1}`)] = key;
    return subscription(sub);
  },
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  [cloud.docs, madeWith, sub] = [{}, {}, null];
  const registration = { pushManager };
  vi.stubGlobal("window", { localStorage: memory() });
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("navigator", {
    onLine: true, serviceWorker: { ready: Promise.resolve(registration), getRegistration: async () => registration },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The app as deployed with these keys. */
async function app(keys: Keys) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", keys.publicKey);
  const [device, { DEFAULT_PREFS, getPrefs }] = await Promise.all([import("@/lib/push/device"), import("@/lib/notify")]);
  return {
    turnOn: () => device.addThisDevice("alice", planner(), DEFAULT_PREFS),
    open: () => device.syncDevices("alice", planner()),
    isOn: () => getPrefs().phone.on,
  };
}

/** Firestore's REST form of a value. */
const rest = (v: unknown): object =>
  v === null ? { nullValue: null }
  : typeof v === "string" ? { stringValue: v }
  : typeof v === "number" ? { integerValue: String(v) }
  : Array.isArray(v) ? { arrayValue: { values: v.map(rest) } }
  : { mapValue: { fields: fields(v as Doc) } };
const fields = (doc: Doc) => Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, rest(v)]));

type Refusal = [status: number, said: string];
/** One run of the sender when the first alert is due. `refusal` is the push service's answer to a wrong key; with `savedMeanwhile` the app writes just before it. */
function send(keys: Keys, refusal: Refusal = [403, ""], savedMeanwhile = false) {
  const config = readConfig({
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "demo", client_email: "sender@demo", private_key: pem }),
    VAPID_PRIVATE_KEY: keys.privateKey, NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
  }) as PushConfig;
  let version = 1;
  const fake = async (url: string, init: RequestInit) => {
    if (url.startsWith("https://oauth2.")) return Response.json({ access_token: "pass" });
    if (url.endsWith(":runQuery")) return Response.json(Object.keys(cloud.docs).map((id) => ({ document: { name: `x/pushDevices/${id}` } })));
    if (url.endsWith(":commit")) {
      const { delete: gone, currentDocument } = JSON.parse(init.body as string).writes[0];
      if (currentDocument.updateTime !== `v${version}`) return Response.json({ error: {} }, { status: 400 });
      if (gone) delete cloud.docs[gone.split("/pushDevices/")[1]];
      return Response.json({ writeResults: [{ updateTime: `v${++version}` }] });
    }
    if (url.includes("/pushDevices/")) {
      const id = url.split("/pushDevices/")[1];
      return Response.json({ name: `x/pushDevices/${id}`, updateTime: `v${version}`, fields: fields(cloud.docs[id]) });
    }
    const signedWith = /k=(.+)$/.exec((init.headers as Record<string, string>).Authorization)![1];
    if (signedWith === madeWith[url]) return new Response(null, { status: 201 });
    if (savedMeanwhile) version++;
    return new Response(refusal[1], { status: refusal[0] });
  };
  const now = Math.min(...Object.values(cloud.docs).map((doc) => doc.nextAt as number));
  return sendDue(config, { now, fetch: fake as typeof fetch });
}

describe("after the alert keys are changed", () => {
  const [old, next] = [generateVAPIDKeys(), generateVAPIDKeys()];
  const turnedOnBefore = async () => {
    await (await app(old)).turnOn();
    expect(await send(old)).toMatchObject({ sent: 1, removed: 0, failed: {} });
  };

  it("a phone that had alerts on gets them again once the app is opened", async () => {
    await turnedOnBefore();
    const phone = await app(next);
    expect(await send(next)).toMatchObject({ sent: 0, removed: 1, failed: { 403: 1 } });
    await phone.open();
    expect(phone.isOn()).toBe(true);
    expect(madeWith[cloud.docs.alice_0.endpoint as string]).toBe(next.publicKey);
    expect(await send(next)).toMatchObject({ sent: 1, removed: 0, failed: {} });
  });

  // Each says it in its own way; the log always says 403, as docs/PHONE-ALERTS.md explains
  it.each<[string, ...Refusal]>([
    ["Chrome", 403, "the key in the authorization header does not correspond to the sender ID used to subscribe this user"],
    ["Chrome, as web.dev has it", 400, "<TITLE>UnauthorizedRegistration</TITLE>"],
    ["Firefox", 401, '{"code":401,"errno":109,"error":"Unauthorized"}'],
    ["Safari", 400, '{"reason":"VapidPkHashMismatch"}'],
  ])("%s: the old address is let go", async (_name, ...refusal) => {
    await turnedOnBefore();
    expect(await send(next, refusal)).toMatchObject({ sent: 0, retry: 0, removed: 1, failed: { 403: 1 } });
    expect(cloud.docs).toEqual({});
  });

  it.each<[...Refusal, logged: string | number]>([
    [400, '{"reason":"BadWebPushRequest"}', 400],
    // Apple's word for a mistake of the sender, which would otherwise delete every iPhone
    [403, '{"reason":"BadJwtToken"}', "bad signature"],
    [413, "", 413],
    [500, "", 500],
  ])("any other refusal (%i %s) leaves the phone alone", async (status, said, logged) => {
    await turnedOnBefore();
    expect(await send(next, [status, said])).toMatchObject({ sent: 0, removed: 0, failed: { [logged]: 1 } });
    expect(Object.keys(cloud.docs)).toEqual(["alice_0"]);
  });

  it("a phone that subscribed again meanwhile is kept", async () => {
    await turnedOnBefore();
    expect(await send(next, [403, ""], true)).toMatchObject({ removed: 0, failed: { 403: 1 } });
    expect(Object.keys(cloud.docs)).toEqual(["alice_0"]);
  });
});
