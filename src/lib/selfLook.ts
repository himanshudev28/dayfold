/** How the planner's own person looks on screen. For display only: nothing here is saved. */
import type { CloudUser } from "./cloud/auth";
import type { FamilyMember } from "./types";

/** The member who is the person using the planner. */
export const SELF_ID = "maya";

/**
 * A name or picture chosen in Settings wins. Otherwise a name they typed in, then
 * their Google first name, then "You". A signed-in person is pictured by their
 * Google photo or not at all ("" shows the first letter): the portrait stored
 * with the member is the demo's.
 */
export function selfLook(
  member: Pick<FamilyMember, "name" | "avatar" | "edited">,
  account: Pick<CloudUser, "name" | "photo"> | null,
  /** prefsOf(state). A photo of "" means "show the first letter". */
  chosen: { name?: string; photo?: string } = {},
): { name: string; avatar: string } {
  // `edited` is also set by a change of role alone, which leaves the placeholder "You" in place
  const typed = member.edited && member.name !== "You" ? member.name : "";
  return {
    name: chosen.name || typed || account?.name.trim().split(/\s+/)[0] || "You",
    avatar: chosen.photo ?? (account ? (account.photo ?? "") : member.avatar),
  };
}
