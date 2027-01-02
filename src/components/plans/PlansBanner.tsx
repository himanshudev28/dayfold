"use client";

import React from "react";
import { Plane } from "lucide-react";
import { SceneBanner } from "@/components/scene/SceneBanner";
import { PlansMotif } from "@/components/scene/motifs/plans";
import "./banner.css";

/** The Plans header. Its controls come as children, so they stay part of the page's own tree. */
export function PlansBanner({ line, trip, children }: { line: string; trip?: string; children: React.ReactNode }) {
  return (
    <SceneBanner
      title="Your year, step by step"
      line={
        <>
          <span className="line-clamp-2">{line}</span>
          {trip && (
            <span className="mt-1 flex items-center gap-1.5">
              <Plane className="h-4 w-4 shrink-0" />
              {trip}
            </span>
          )}
        </>
      }
      motif={PlansMotif}
      control={children}
    />
  );
}
