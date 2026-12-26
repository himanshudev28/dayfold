/** Google sign-in. Nothing here loads Firebase until one of the async calls runs. */
import type { User } from "firebase/auth";
import { cloudConfigured, getCloud } from "./client";

export interface CloudUser {
  uid: string;
  /** Empty when Google has none and they have not told us yet. */
  name: string;
  email: string;
  photo: string | null;
}

export type AuthErrorCode = "closed" | "blocked" | "offline" | "unavailable" | "failed";

const MESSAGES: Record<AuthErrorCode, string> = {
  closed: "The Google window was closed before sign-in finished.",
  blocked: "Your browser blocked the Google window. Allow pop-ups for this site, then try again.",
  offline: "You seem to be offline. Connect to the internet, then try again.",
  unavailable: "Sign-in is not available on this address or in this copy of Dayfold.",
  failed: "Sign-in did not work. Please try again.",
};

/** `message` is ready to show to the person. */
export class AuthError extends Error {
  constructor(readonly code: AuthErrorCode) {
    super(MESSAGES[code]);
    this.name = "AuthError";
  }
}

function toAuthError(error: unknown): AuthError {
  if (error instanceof AuthError) return error;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return new AuthError("offline");
  switch ((error as { code?: string } | null)?.code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return new AuthError("closed");
    case "auth/popup-blocked":
      return new AuthError("blocked");
    case "auth/network-request-failed":
      return new AuthError("offline");
    case "auth/unauthorized-domain":
    case "auth/operation-not-allowed":
    case "auth/operation-not-supported-in-this-environment":
      return new AuthError("unavailable");
    default:
      return new AuthError("failed");
  }
}

const HINT_KEY = "dayfold_signed_in";
/** So a reload greets them at once, before Firebase has loaded. */
export const NAME_KEY = "dayfold_name";
export const MAX_NAME = 40;

function setHint(user: CloudUser | null) {
  try {
    if (user) {
      window.localStorage.setItem(HINT_KEY, "1");
      window.localStorage.setItem(NAME_KEY, user.name);
    } else {
      window.localStorage.removeItem(HINT_KEY);
      window.localStorage.removeItem(NAME_KEY);
    }
  } catch {
    // Without storage the hint is only lost, sign-in still works
  }
}

export function wasSignedIn(): boolean {
  try {
    return window.localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return false;
  }
}

/** The name of whoever was signed in here, or "" for a guest. */
export function rememberedName(): string {
  try {
    return (wasSignedIn() && window.localStorage.getItem(NAME_KEY)) || "";
  } catch {
    return "";
  }
}

function toCloudUser(user: User): CloudUser {
  return {
    uid: user.uid,
    name: user.displayName?.trim() ?? "",
    email: user.email ?? "",
    photo: user.photoURL,
  };
}

export async function watchUser(cb: (u: CloudUser | null) => void): Promise<() => void> {
  const { auth } = await getCloud();
  const { onAuthStateChanged } = await import("firebase/auth");
  return onAuthStateChanged(auth, (user) => {
    const found = user ? toCloudUser(user) : null;
    setHint(found);
    cb(found);
  });
}

/**
 * Fetches the SDK ahead of the click. Browsers only allow a popup shortly after
 * a tap, so downloading it then can get the window blocked.
 */
export function prepareSignIn(): void {
  if (!cloudConfigured()) return;
  void getCloud().catch(() => {});
}

export async function signInWithGoogle(): Promise<CloudUser> {
  if (!cloudConfigured()) throw new AuthError("unavailable");
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new AuthError("offline");
  try {
    const { auth } = await getCloud();
    const { GoogleAuthProvider, signInWithPopup } = await import("firebase/auth");
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const result = await signInWithPopup(auth, provider);
    const user = toCloudUser(result.user);
    setHint(user);
    return user;
  } catch (error) {
    throw toAuthError(error);
  }
}

export async function signOutUser(): Promise<void> {
  const { auth } = await getCloud();
  const { signOut } = await import("firebase/auth");
  await signOut(auth);
  setHint(null);
}

/** Keeps the name with the account, so every device greets them the same way. */
export async function saveUserName(name: string): Promise<CloudUser> {
  const { auth } = await getCloud();
  const { updateProfile } = await import("firebase/auth");
  if (!auth.currentUser) throw new AuthError("failed");
  await updateProfile(auth.currentUser, { displayName: name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME) });
  const user = toCloudUser(auth.currentUser);
  setHint(user);
  return user;
}

/** The first name, for greetings; "" when there is none to use. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0];
}

/** What to call the account where something has to be shown. */
export function accountName(user: CloudUser): string {
  return user.name || user.email || "Your account";
}
