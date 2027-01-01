/** Stands in for src/lib/cloud/auth.ts. Like Firebase, it tells every window of the browser who is signed in. */
import type { CloudUser } from "../../src/lib/cloud/auth";

const KEY = "fake_user";
const HINT = "dayfold_signed_in";
export const NAME_KEY = "dayfold_name";
const user = (): CloudUser | null => JSON.parse(localStorage.getItem(KEY) ?? "null");
const listeners = new Set<() => void>();

function hint(now: CloudUser | null) {
  if (now) {
    localStorage.setItem(HINT, "1");
    localStorage.setItem(NAME_KEY, now.name);
  } else {
    localStorage.removeItem(HINT);
    localStorage.removeItem(NAME_KEY);
  }
}
export const wasSignedIn = () => localStorage.getItem(HINT) === "1";
export const rememberedName = () => localStorage.getItem(NAME_KEY) ?? "";
export const firstName = (name: string) => name.split(" ")[0];

export async function watchUser(cb: (user: CloudUser | null) => void) {
  const tell = () => {
    hint(user());
    cb(user());
  };
  const heard = (e: StorageEvent) => e.key === KEY && tell();
  window.addEventListener("storage", heard);
  listeners.add(tell);
  setTimeout(tell, 50);
  return () => {
    window.removeEventListener("storage", heard);
    listeners.delete(tell);
  };
}
export async function signInWithGoogle() {
  const now = { uid: "u", name: "Test Person", email: "test@example.com", photo: null };
  localStorage.setItem(KEY, JSON.stringify(now));
  hint(now);
  return now;
}
export async function signOutUser() {
  localStorage.removeItem(KEY);
  listeners.forEach((tell) => tell());
}
export const saveUserName = async () => user()!;
