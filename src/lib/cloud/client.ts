/**
 * The one place Firebase is loaded. Only type imports are static, so the SDK is
 * a separate chunk that guests never download.
 */
import type { FirebaseApp } from "firebase/app";
import type { Auth } from "firebase/auth";
import type { Firestore } from "firebase/firestore";

export interface Cloud {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

// Next.js only inlines NEXT_PUBLIC_ values that are written out in full
const EMULATOR = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1";

// The emulator never sees the real project's settings
const CONFIG = EMULATOR
  ? { apiKey: "demo-key", authDomain: "demo-dayfold.firebaseapp.com", projectId: "demo-dayfold", appId: "demo-app" }
  : {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    };

export function cloudConfigured(): boolean {
  return Boolean(CONFIG.apiKey && CONFIG.authDomain && CONFIG.projectId && CONFIG.appId);
}

async function load(): Promise<Cloud> {
  if (!cloudConfigured()) throw new Error("Sign-in is not set up in this copy of Dayfold.");
  const [{ initializeApp, getApps }, authSdk, firestoreSdk] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
    import("firebase/firestore"),
  ]);
  const app = getApps()[0] ?? initializeApp(CONFIG);
  const auth = authSdk.getAuth(app);
  let db: Firestore;
  try {
    // Memory cache only: the planner keeps its own device copy
    db = firestoreSdk.initializeFirestore(app, { localCache: firestoreSdk.memoryLocalCache() });
    if (EMULATOR) {
      authSdk.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      firestoreSdk.connectFirestoreEmulator(db, "127.0.0.1", 8080);
    }
  } catch {
    // Already set up (hot reload): reuse it
    db = firestoreSdk.getFirestore(app);
  }
  return { app, auth, db };
}

let cloud: Promise<Cloud> | null = null;

export function getCloud(): Promise<Cloud> {
  cloud ??= load().catch((error: unknown) => {
    cloud = null; // a failed download (offline) can be tried again
    throw error;
  });
  return cloud;
}
