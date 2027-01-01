"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, UserRound } from "lucide-react";
import { CARD, CardHead } from "@/components/shared/Drawers";
import { MAX_NAME } from "@/lib/cloud/auth";
import { prefsOf, setPref } from "@/lib/planner-docs";
import { SELF_ID, selfLook } from "@/lib/selfLook";
import { usePlanner } from "@/lib/store";
import { FOCUS, HEADING, messageOf, NOTE, Problem } from "./controls";
import { smallPhoto } from "./photo";

const BUTTON = "dl-btn dl-btn-ghost min-h-11";

/** Name and picture: the account's until the person chooses their own. */
export function You() {
  const { state, change, account, saveName } = usePlanner();
  const prefs = prefsOf(state);
  const member = state.family?.find((m) => m.id === SELF_ID);
  const own = selfLook(member ?? { name: "You", avatar: "" }, account);
  // What is shown with nothing chosen here
  const usual = own.name === "You" ? "" : own.name;
  const name = prefs.name ?? usual;
  const photo = prefs.photo ?? own.avatar;

  /* The field keeps its own text: a controlled one could have what was just typed
     put back, on a busy machine, before Enter was read. `filled` is what it was
     last given or saved: while it still says that, nobody has typed in it */
  const field = useRef<HTMLInputElement>(null);
  const filled = useRef(name);
  const show = (el: HTMLInputElement, text: string) => {
    el.value = filled.current = text;
  };
  useEffect(() => {
    const el = field.current;
    // A name arriving from elsewhere does not take over what is being typed
    if (el && (el.value === filled.current || document.activeElement !== el)) show(el, name);
  }, [name]);
  const [problem, setProblem] = useState("");
  const [broken, setBroken] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const commit = async (el: HTMLInputElement) => {
    // Untouched: writing it would put an old name back over a newer one
    if (el.value === filled.current) return show(el, name);
    const next = el.value.trim().replace(/\s+/g, " ");
    show(el, next || usual);
    if (next === name) return;
    setProblem("");
    change((s) => setPref(s, "name", next || undefined));
    // The greeting reads the account's name, so that follows
    if (account && next) {
      try {
        await saveName(next);
      } catch {
        setProblem("Saved in your planner, but your account's name could not be changed. Check the connection.");
      }
    }
  };

  // Leaving the page (Back, an address) takes the field away with no blur
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    const el = field.current!;
    return () => void latest.current(el);
  }, []);

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = ""; // the same picture can be picked again
    if (!chosen) return;
    setProblem("");
    try {
      const url = await smallPhoto(chosen);
      change((s) => setPref(s, "photo", url));
    } catch (error) {
      setProblem(messageOf(error));
    }
  };

  return (
    <section aria-label="You" className={CARD}>
      <CardHead icon={UserRound} tone="pink" title="You" sub="Your name and photo." />
      <div className="flex items-center gap-4">
        <span
          data-testid="settings-photo"
          className="flex h-[72px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--dl-fill,#3451e8)] text-[28px] font-bold text-white"
        >
          {photo && broken !== photo ? (
            <img
              src={photo}
              alt="Your photo"
              referrerPolicy="no-referrer"
              onError={() => setBroken(photo)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span aria-hidden="true">{(name || "You").charAt(0).toUpperCase()}</span>
          )}
        </span>
        <form
          className="min-w-0 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            void commit(field.current!);
          }}
        >
          <label htmlFor="settings-name" className={HEADING}>
            Name
          </label>
          <input
            ref={field}
            id="settings-name"
            autoComplete="name"
            enterKeyHint="done"
            maxLength={MAX_NAME}
            defaultValue={name}
            placeholder="Your name"
            onBlur={(e) => void commit(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === "Escape") show(e.currentTarget, name);
            }}
            className={`mt-1.5 h-11 w-full rounded-xl border border-[var(--dl-line-2)] bg-[var(--dl-surface)] px-3 text-[14px] text-[var(--dl-ink)] ${FOCUS}`}
          />
        </form>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => file.current?.click()} className={BUTTON}>
          <Camera className="h-4 w-4" />
          {photo ? "Change photo" : "Add photo"}
        </button>
        {photo && (
          <button type="button" onClick={() => change((s) => setPref(s, "photo", ""))} className={BUTTON}>
            Remove photo
          </button>
        )}
        {prefs.photo !== undefined && own.avatar && (
          <button type="button" onClick={() => change((s) => setPref(s, "photo", undefined))} className={BUTTON}>
            {account ? "Use Google photo" : "Use the first photo"}
          </button>
        )}
        <input ref={file} type="file" accept="image/*" onChange={pick} className="hidden" data-testid="settings-photo-file" />
      </div>
      {problem ? <Problem text={problem} /> : <p className={`mt-2 ${NOTE}`}>Leave the name empty to use the usual one.</p>}
    </section>
  );
}
