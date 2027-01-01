"use client";

import React, { useState } from "react";
import { toneGradient } from "@/components/shared/Drawers";
import type { FamilyMember } from "@/lib/types";

export function Avatar({ member, size, ring }: { member: FamilyMember; size: number; ring?: boolean }) {
  // A picture that will not load gives way to the first letter
  const [failed, setFailed] = useState("");
  const shadow = ring ? `0 0 0 2.5px var(--dl-surface), 0 0 0 4.5px var(--dl-tone-${member.tone})` : undefined;
  if (!member.avatar || failed === member.avatar) {
    return (
      <span
        role="img"
        aria-label={member.name}
        className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
        style={{ width: size, height: size, fontSize: size * 0.42, background: toneGradient(member.tone), boxShadow: shadow }}
      >
        {[...member.name][0]?.toUpperCase()}
      </span>
    );
  }
  // Demo planners saved before the owner had a portrait of their own carry Arjun's
  const src = member.id === "maya" && member.avatar === "/family/arjun.webp" ? "/family/maya.webp" : member.avatar;
  return (
    <img
      src={src}
      alt={member.name}
      // Google's photo address refuses some requests that name the page they came from
      referrerPolicy="no-referrer"
      onError={() => setFailed(member.avatar)}
      className="shrink-0 rounded-full object-cover"
      style={{
        width: size,
        height: size,
        background: `var(--dl-soft-${member.tone})`,
        boxShadow: shadow,
      }}
    />
  );
}
