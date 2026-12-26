/** Google sign-in. Nothing here loads Firebase until one of the async calls runs. */
import type { User } from "firebase/auth";
import { cloudConfigured, getCloud } from "./client";

export interface CloudUser {
  uid: string;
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

function setHint(on: boolean) {
  try {
    if (on) window.localStorage.setItem(HINT_KEY, "1");
    else window.localStorage.removeItem(HINT_KEY);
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

function toCloudUser(user: User): CloudUser {
  return {
    uid: user.uid,
    name: user.displayName?.trim() || user.email?.split("@")[0] || "You",
    email: user.email ?? "",
    photo: user.photoURL,
  };
}

export async function watchUser(cb: (u: CloudUser | null) => void): Promise<() => void> {
  const { auth } = await getCloud();
  const { onAuthStateChanged } = await import("firebase/auth");
  return onAuthStateChanged(auth, (user) => {
    setHint(Boolean(user));
    cb(user ? toCloudUser(user) : null);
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
    setHint(true);
    return toCloudUser(result.user);
  } catch (error) {
    throw toAuthError(error);
  }
}

export async function signOutUser(): Promise<void> {
  const { auth } = await getCloud();
  const { signOut } = await import("firebase/auth");
  await signOut(auth);
  setHint(false);
}

/** The name the greetings use. */
export function greetingName(user: CloudUser | null | undefined): string {
  return user?.name.trim().split(/\s+/)[0] || "Himanshu";
}
