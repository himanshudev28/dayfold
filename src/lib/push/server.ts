/** Sends the phone reminders that are due. Server only: run by the schedule in vercel.json. */
import { createECDH, createSign } from "node:crypto";
import { generateRequestDetails } from "web-push";

const MINUTE = 60_000;
/** Older reminders are dropped: "starts soon" is wrong an hour later. */
const LATE = 60 * MINUTE;
/** 96 full runs a day make 9,600 writes, of Firestore's 20,000 free; twice that only while the push services are down. */
const DEVICES_PER_RUN = 100;
const ITEMS_PER_DEVICE = 10;
const AT_ONCE = 10;
/** No device is started after this. One can take 40 seconds at worst, and the route may run for 60. */
const START_UNTIL = 12_000;
const TIMEOUT = 8_000;
const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Settings */

export interface PushConfig {
  project: string;
  email: string;
  key: string;
  vapid: { subject: string; publicKey: string; privateKey: string };
}

/** The settings, or a sentence saying what is wrong. The sentence never holds a value. */
export function readConfig(env: Record<string, string | undefined>): PushConfig | string {
  const missing = ["FIREBASE_SERVICE_ACCOUNT", "VAPID_PRIVATE_KEY", "NEXT_PUBLIC_VAPID_PUBLIC_KEY"].filter(
    (name) => !env[name]?.trim(),
  );
  if (missing.length) return `not set: ${missing.join(", ")}`;

  let account: Record<string, unknown> | null = null;
  try {
    account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT!);
  } catch {
    // said below
  }
  const { project_id: project, client_email: email, private_key: key } = account ?? {};
  if (typeof project !== "string" || !/^[a-z0-9-]+$/.test(project) || typeof email !== "string" || typeof key !== "string") {
    return "FIREBASE_SERVICE_ACCOUNT is not the whole key file";
  }

  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim();
  const privateKey = env.VAPID_PRIVATE_KEY!.trim();
  try {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (pair.getPublicKey("base64url") !== publicKey) return "the two VAPID keys do not belong together";
  } catch {
    return "VAPID_PRIVATE_KEY is not a valid key";
  }
  // Push services want an address to reach the sender; Vercel fills in this site's own
  const site = env.VERCEL_PROJECT_PRODUCTION_URL || "dayfold-nine.vercel.app";
  return { project, email, key, vapid: { subject: `https://${site}`, publicKey, privateKey } };
}

/** Where a push may go */

const HOSTS = ["fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com"];
/** Windows gives each region its own name. */
const WINDOWS = /^[a-z0-9-]+\.notify\.windows\.com$/;

/** Endpoints come from users, so only the real push services are ever called. */
export function isPushService(endpoint: string) {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" && !url.port && !url.username && !url.password &&
    (HOSTS.includes(url.hostname) || WINDOWS.test(url.hostname))
  );
}

/** Firestore's REST form of a document */

interface Value {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  nullValue?: null;
  arrayValue?: { values?: Value[] };
  mapValue?: { fields?: Record<string, Value> };
}
interface Doc {
  name: string;
  updateTime: string;
  fields?: Record<string, Value>;
}
const text = (value: Value | undefined) => value?.stringValue ?? "";
const number = (value: Value | undefined) => Number(value?.integerValue ?? value?.doubleValue ?? NaN);

/** What to send now, and what stays for later. Late and malformed items are dropped. */
function split(doc: Doc, now: number) {
  const all = doc.fields?.items?.arrayValue?.values ?? [];
  const fresh = all
    .map((raw) => {
      const f = raw.mapValue?.fields ?? {};
      const [id, kind, title, body] = [f.id, f.kind, f.title, f.body].map(text);
      const sound = id && title && id.length <= 200 && kind.length <= 20 && title.length <= 80 && body.length <= 160;
      return { raw, at: sound ? number(f.at) : NaN, rawAt: f.at, payload: { id, kind, title, body } };
    })
    .filter((item) => item.at >= now - LATE)
    .sort((a, b) => a.at - b.at);
  const due = fresh.filter((item) => item.at <= now).slice(0, ITEMS_PER_DEVICE);
  return { due, rest: fresh.slice(due.length), dropped: all.length - fresh.length };
}
type Item = ReturnType<typeof split>["due"][number];

/** The run */

type Fetch = typeof fetch;

async function getToken(config: PushConfig, now: number, fetch: Fetch): Promise<string> {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const iat = Math.floor(now / 1000);
  const claims = { iss: config.email, scope: "https://www.googleapis.com/auth/datastore", aud: TOKEN_URL, iat, exp: iat + 600 };
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(config.key, "base64url");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`Google sign-in answered ${res.status}`);
  return (await res.json()).access_token;
}

const NO_ANSWER = "no answer";
/** The address was made with an earlier alert key. Other ways of saying so are counted as this one too. */
const OLD_KEY = 403;
/** What Apple and Google may say instead, whatever the status. */
const OLD_KEY_TEXT = /VapidPkHashMismatch|UnauthorizedRegistration/;
/** 2xx is sent, 404, 410 and OLD_KEY mean the address is of no more use, and these may work later. */
const isBusy = (answer: number | string) => answer === NO_ANSWER || answer === 429 || (typeof answer === "number" && answer >= 500);

async function deliver(config: PushConfig, doc: Doc, payload: object, fetch: Fetch): Promise<number | string> {
  const endpoint = text(doc.fields?.endpoint);
  if (!isPushService(endpoint)) return "refused address";
  const keys = { p256dh: text(doc.fields?.p256dh), auth: text(doc.fields?.auth) };
  const { headers, body } = generateRequestDetails({ endpoint, keys }, JSON.stringify(payload), {
    vapidDetails: config.vapid,
    TTL: LATE / 1000,
    urgency: "high",
  });
  delete headers["Content-Length"]; // fetch sets it

  const attempt = async () => {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: headers as Record<string, string>,
        body: body as BodyInit,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT),
      });
      const said = await res.text();
      if (said.includes("BadJwtToken")) return "bad signature"; // Apple's 403 for a mistake of ours: the phone is fine
      return res.status === 401 || OLD_KEY_TEXT.test(said) ? OLD_KEY : res.status; // Firefox says 401
    } catch {
      return NO_ANSWER;
    }
  };
  const answer = await attempt();
  // A service that said it is busy gets one more try now; one that is silent waits for the next run
  return isBusy(answer) && answer !== NO_ANSWER ? attempt() : answer;
}

/** Sends everything due and returns counts, which are safe to log. Throws only when the list cannot be read. */
export async function sendDue(config: PushConfig, { now = Date.now(), fetch = globalThis.fetch as Fetch } = {}) {
  const started = Date.now();
  const api = "https://firestore.googleapis.com/v1/";
  const headers = {
    Authorization: `Bearer ${await getToken(config, now, fetch)}`,
    "Content-Type": "application/json",
  };
  const root = `projects/${config.project}/databases/(default)/documents`;
  const call = (path: string, method: string, body?: object) =>
    fetch(api + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) });

  /* Only devices with something due are read, and a null nextAt never matches. Names
     first, then one by one, so that one very large document cannot stop the others */
  const found = await call(`${root}:runQuery`, "POST", {
    structuredQuery: {
      select: { fields: [{ fieldPath: "__name__" }] },
      from: [{ collectionId: "pushDevices" }],
      where: { fieldFilter: { field: { fieldPath: "nextAt" }, op: "LESS_THAN_OR_EQUAL", value: { integerValue: String(now) } } },
      orderBy: [{ field: { fieldPath: "nextAt" } }],
      limit: DEVICES_PER_RUN,
    },
  });
  if (!found.ok) throw new Error(`Firestore answered ${found.status}`);
  const queue = ((await found.json()) as { document?: Doc }[]).flatMap((row) => row.document?.name ?? []);

  /** Stores a device's list, or with no list deletes the device, if nobody has changed it since `updateTime`. */
  async function save(name: string, updateTime: string, items: Item[] | null) {
    const fields = items && {
      items: { arrayValue: { values: items.map((item) => item.raw) } },
      nextAt: items[0]?.rawAt ?? { nullValue: null },
    };
    const change = fields ? { update: { name, fields }, updateMask: { fieldPaths: ["items", "nextAt"] } } : { delete: name };
    const res = await call(`${root}:commit`, "POST", { writes: [{ ...change, currentDocument: { updateTime } }] });
    const { writeResults, commitTime } = await res.json();
    return res.ok ? ((writeResults?.[0]?.updateTime ?? commitTime) as string) : null;
  }

  const count = { devices: queue.length, sent: 0, retry: 0, dropped: 0, removed: 0, skipped: 0, failed: {} as Record<string, number> };

  async function handle(name: string) {
    const read = await call(name, "GET");
    const doc: Doc | null = read.ok ? await read.json() : null;
    // Gone, or already dealt with by the app or another run
    if (!doc || !(number(doc.fields?.nextAt) <= now)) {
      count.skipped++;
      return;
    }
    const { due, rest, dropped } = split(doc, now);
    /* Claimed before sending. The write only works on the version read above, so
       when two runs overlap, or the app has just saved a new list, one of them wins */
    const claimed = await save(name, doc.updateTime, rest);
    if (!claimed) {
      count.skipped++; // the next run looks again
      return;
    }
    count.dropped += dropped;
    const answers = await Promise.all(
      due.map((item) => deliver(config, doc, item.payload, fetch).catch(() => "bad device keys")),
    );
    const isGone = (answer: number | string) => answer === 404 || answer === 410;
    for (const answer of answers) {
      if (typeof answer === "number" && answer >= 200 && answer < 300) count.sent++;
      else if (!isGone(answer)) count.failed[answer] = (count.failed[answer] ?? 0) + 1;
    }
    // Without its document, a phone with an old key subscribes again by itself when the app is next opened
    if (answers.some((answer) => isGone(answer) || answer === OLD_KEY)) {
      // Only this version: the app may have put a new phone in the same place
      if (await save(name, claimed, null)) count.removed++;
      return;
    }
    // Back on the list for the next run, until they are too late. Not over a list the app has saved since
    const busy = due.filter((_, i) => isBusy(answers[i]));
    if (busy.length && (await save(name, claimed, [...busy, ...rest]))) count.retry += busy.length;
  }

  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (queue.length && Date.now() - started < START_UNTIL) {
        await handle(queue.shift()!).catch(() => count.skipped++);
      }
    }),
  );
  return count;
}
