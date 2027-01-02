"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Cake,
  ChartColumn,
  Check,
  ChevronDown,
  Droplets,
  Gift,
  ListChecks,
  Phone,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBasket,
  Sprout,
  Trash2,
  Users,
} from "lucide-react";
import { usePlanner } from "@/lib/store";
import { Avatar } from "@/components/family/Avatar";
import { ChoreIcon } from "@/components/family/ChoreIcon";
import { SceneBanner } from "@/components/scene/SceneBanner";
import { FamilyMotif } from "@/components/scene/motifs/family";
import { GiftIdeas } from "@/components/family/GiftIdeas";
import { JobForm } from "@/components/family/JobForm";
import { ListDrawer, type OpenList } from "@/components/family/ListDrawer";
import { SelfForm } from "@/components/family/SelfForm";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { passTurn, weekHelpedOf, weekNotStarted } from "@/lib/family/turns";
import { addDays } from "@/lib/dates";
import { birthdayLabel } from "@/lib/day";
import { callEvery } from "@/lib/items";
import { prefsOf } from "@/lib/planner-docs";
import { SELF_ID, selfLook } from "@/lib/selfLook";
import type { ContactBubble, FamilyMember, PlantItem, SharedListItem, ToneKey } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { CARD, CardHead, CountUp, toneGradient, ViewRoot } from "@/components/shared/Drawers";

const LIST_TABS = ["chores", "groceries"] as const;
type ListTab = (typeof LIST_TABS)[number];

/** Icing colour per birthday, where it differs from the tone stored with it. */
const CAKE_TONE: Record<string, ToneKey> = { bd1: "pink" };

/** Slice colours, taken in turn. */
const WHEEL_TONES: ToneKey[] = ["blue", "coral", "green", "violet", "sun", "sky", "pink", "ink"];
/** The last slice meets the first, so it must not repeat its colour. */
const wheelTone = (i: number, count: number) => WHEEL_TONES[i === count - 1 && i % WHEEL_TONES.length === 0 ? 1 : i % WHEEL_TONES.length];
/** More slices than this have no room for words; the result still names the chore. */
const MAX_WHEEL_LABELS = 16;
const onSlice = (text: string) => (text.length > 13 ? `${[...text].slice(0, 12).join("").trimEnd()}…` : text);
/** Point on the wheel, with 0 degrees at the top, going clockwise. */
const onWheel = (deg: number, r: number) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: +(110 + r * Math.cos(rad)).toFixed(3), y: +(110 + r * Math.sin(rad)).toFixed(3) };
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A card's subtitle that wraps rather than being cut off. */
const Sub = ({ children }: { children: React.ReactNode }) => <span className="block whitespace-normal">{children}</span>;

const turnOf = (name: string) => (name === "You" ? "Your turn" : `${name}'s turn`);

export function FamilyView() {
  const {
    state,
    change,
    toggleSharedListItem,
    addSharedListItem,
    removeSharedListItem,
    waterPlant,
    advancePlantsDays,
    advanceContactsDays,
    callContact,
    setEditing,
    todayKey,
    account,
    demo,
    showToast,
    removeSharedListItem: dropListItem,
  } = usePlanner();
  const family = state.family.map((m) => {
    if (m.id !== SELF_ID) return m;
    const look = selfLook(m, account, prefsOf(state));
    // The portrait saved with "You" is the demo's, and is shown only with the demo
    return { ...m, ...look, avatar: !demo && look.avatar.startsWith("/family/") ? "" : look.avatar };
  });

  const [tab, setTab] = useState<ListTab>("chores");
  const [draft, setDraft] = useState("");
  const [assignee, setAssignee] = useState(0);
  const [litCake, setLitCake] = useState<string | null>(null);
  const [job, setJob] = useState<{ id?: string } | null>(null);
  const [openList, setOpenList] = useState<OpenList | null>(null);
  const [selfOpen, setSelfOpen] = useState(false);
  /** Birthdays whose gift ideas were opened or shut by hand; the next one starts open. */
  const [giftsOpen, setGiftsOpen] = useState<Record<string, boolean>>({});
  const addJobButton = useRef<HTMLButtonElement>(null);
  const draftInput = useRef<HTMLInputElement>(null);
  const [helper, setHelper] = useState<string | null>(null);

  const memberById = (id: string) => family.find((m) => m.id === id) ?? family[0];

  const list = state.sharedLists.filter((i) => i.list === tab);
  const listLeft = list.filter((i) => !i.done).length;
  // Finished items sink to the bottom
  const listRows = [...list.filter((i) => !i.done), ...list.filter((i) => i.done)];
  const person = family[assignee % family.length];

  const nextBirthday = [...state.birthdays].sort((a, b) => a.daysLeft - b.daysLeft)[0];
  const cakeTone = (b: { id: string; tone: ToneKey }) => CAKE_TONE[b.id] ?? b.tone;
  const giftsShown = (id: string) => giftsOpen[id] ?? id === nextBirthday?.id;

  const callRatio = (c: ContactBubble) => c.daysSince / callEvery(c);
  // Most overdue first, so whoever was just called goes to the end
  const contacts = [...state.contacts].sort((a, b) => callRatio(b) - callRatio(a));
  const overdue = state.contacts.filter((c) => callRatio(c) >= 1).length;
  const thirsty = state.plants.filter((p) => p.daysUntilWater <= 0).length;

  const openChores = state.sharedLists.filter((i) => i.list === "chores" && !i.done);

  /** The same chore under another name. The list has no reassign, so it goes back on at the top. */
  const giveChore = (chore: SharedListItem, member: FamilyMember) => {
    dropListItem(chore.id);
    addSharedListItem("chores", chore.text, member.id);
    // Takes the place of the delete's notice, whose Undo would now make a second copy
    showToast({ title: `${chore.text} goes to ${member.name}`, subtitle: "On the chores list", tone: "violet", icon: "check" });
  };

  // Bars count this week; the all-time total is kept and named beside them
  const seeded = demo && weekNotStarted(state.family);
  const week = new Map(family.map((m) => [m.id, seeded ? m.helpedCount : weekHelpedOf(m, todayKey)]));
  const helped = (m: FamilyMember) => week.get(m.id) ?? 0;
  const allTime = family.reduce((s, m) => s + m.helpedCount, 0);
  const jobs = family.reduce((s, m) => s + helped(m), 0);
  const leader = family.reduce((best, m) => (helped(m) > helped(best) ? m : best), family[0]);
  const chartMax = Math.max(8, ...family.map(helped));

  // The banner's line: a job of your own before anyone else's, then the next birthday
  const turn = state.turnChores.find((c) => c.currentId === SELF_ID) ?? state.turnChores[0];
  const bannerLine =
    [
      turn && `${turnOf(memberById(turn.currentId).name)}: ${turn.name}.`,
      nextBirthday &&
        `${nextBirthday.name}'s birthday is ${nextBirthday.daysLeft === 0 ? "today" : nextBirthday.daysLeft === 1 ? "tomorrow" : `in ${nextBirthday.daysLeft} days`}.`,
    ]
      .filter(Boolean)
      .join(" ") || "Add jobs and birthdays, and what is next shows here.";

  return (
    <ViewRoot>
      <SceneBanner
        title="Home, together."
        line={<span className="line-clamp-3">{bannerLine}</span>}
        motif={FamilyMotif}
        control={
          <>
            <button type="button" onClick={() => setEditing({ kind: "member" })} className="dl-scene-glass">
              <Plus className="h-4 w-4" />
              Add member
            </button>
            <div className="flex -space-x-3">
              {family.map((m, i) => (
                <motion.div
                  key={m.id}
                  className="relative"
                  initial={{ opacity: 0, x: 16, scale: 0.7 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 320, damping: 20, delay: 0.15 + i * 0.07 }}
                  whileHover={{ y: -6, zIndex: 2 }}
                >
                  <Avatar member={m} size={44} ring />
                </motion.div>
              ))}
            </div>
          </>
        }
      />

      {/* The family + birthdays */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className={CARD}>
          <CardHead
            icon={Users}
            tone="coral"
            title="The family"
            sub={<Sub>{state.turnChores.length ? "Tap Pass when a job is done" : "Who does what at home"}</Sub>}
            right={
              <button type="button" aria-label="Add a family member" onClick={() => setEditing({ kind: "member" })} className="dl-btn dl-btn-sm dl-btn-ghost">
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {family.map((m, i) => (
              <MemberTile
                key={m.id}
                member={m}
                index={i}
                up={state.turnChores.filter((c) => memberById(c.currentId).id === m.id).length}
                toDo={state.sharedLists.filter((c) => c.list === "chores" && !c.done && memberById(c.assigneeId).id === m.id).length}
                // The shared form cannot change a name chosen in Settings
                onEdit={() => (m.id === SELF_ID && prefsOf(state).name ? setSelfOpen(true) : setEditing({ kind: "member", id: m.id }))}
              />
            ))}
          </div>
          {state.turnChores.length > 0 ? (
            <div className="mt-5 mb-1 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--dl-ink-3)] uppercase">Whose turn</p>
              <button
                ref={addJobButton}
                type="button"
                aria-label="Add a job"
                onClick={() => setJob({})}
                className="dl-btn dl-btn-sm dl-btn-ghost pointer-coarse:min-h-11"
              >
                <Plus className="h-3.5 w-3.5" />
                Add job
              </button>
            </div>
          ) : (
            <EmptyLine className="mt-5" action={{ label: "Add a job", onClick: () => setJob({}) }}>
              No whose-turn jobs yet.
            </EmptyLine>
          )}
          <div className="divide-y divide-[var(--dl-line)]">
            {state.turnChores.map((c) => {
              const now = memberById(c.currentId);
              return (
                <div key={c.id} className="flex min-h-[60px] items-center gap-3 py-2">
                  <button
                    type="button"
                    aria-label={`Edit job: ${c.name}`}
                    title="Edit"
                    onClick={() => setJob({ id: c.id })}
                    className="group/job flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[12px] text-left sm:gap-3"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--dl-surface-2)]">
                      <ChoreIcon icon={c.icon} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="min-w-0 text-[13.5px] font-semibold break-words">{c.name}</span>
                        <Pencil className="h-3 w-3 shrink-0 text-[var(--dl-ink-3)] group-hover/job:text-[var(--dl-primary)]" />
                      </span>
                      <span className="block truncate text-[12px] text-[var(--dl-ink-3)]">then {memberById(c.nextId).name}</span>
                    </span>
                  </button>
                  <div className="relative h-11 w-12 shrink-0 overflow-hidden sm:w-[116px]">
                    <AnimatePresence initial={false}>
                      <motion.div
                        key={c.currentId}
                        initial={{ x: 60, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        exit={{ x: -60, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 320, damping: 28 }}
                        className="absolute inset-0 flex items-center justify-end gap-2 pr-1.5"
                      >
                        <span
                          className="hidden truncate text-[12.5px] font-semibold sm:inline"
                          style={{ color: `var(--dl-tone-${now.tone})` }}
                        >
                          {now.name}
                        </span>
                        <Avatar member={now} size={32} ring />
                      </motion.div>
                    </AnimatePresence>
                  </div>
                  <button
                    type="button"
                    aria-label={`${c.name} done. Pass to ${memberById(c.nextId).name}`}
                    onClick={(e) => {
                      triggerBurst(e, turnOf(memberById(c.nextId).name), 700);
                      change((s) => passTurn(s, c.id, todayKey, demo));
                      showToast({ title: "Chore passed", subtitle: "One less job on the list.", tone: "coral", icon: "heart" });
                    }}
                    className="dl-btn dl-btn-ghost dl-btn-sm shrink-0 pointer-coarse:min-h-11"
                  >
                    Pass
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className={CARD}>
          <CardHead
            icon={Cake}
            tone="pink"
            title="Birthdays"
            sub={nextBirthday && <Sub>Tap a cake to light it</Sub>}
            right={
              <button type="button" onClick={() => setEditing({ kind: "birthday" })} className="dl-btn dl-btn-sm dl-btn-ghost">
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            }
          />
          <div className="divide-y divide-[var(--dl-line)]">
            {state.birthdays.map((b) => (
              <div key={b.id}>
              <div className="flex items-center gap-1">
              <motion.button
                type="button"
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.98 }}
                transition={{ type: "spring", stiffness: 380, damping: 22 }}
                aria-label={`${b.name}'s birthday in ${plural(b.daysLeft, "day")}. Light the candles`}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 text-left"
                onMouseEnter={() => setLitCake(b.id)}
                onMouseLeave={() => setLitCake(null)}
                onFocus={() => setLitCake(b.id)}
                onBlur={() => setLitCake(null)}
                onClick={(e) => triggerBurst(e, `${plural(b.daysLeft, "sleep")}!`, 740)}
              >
                <CakeArt tone={cakeTone(b)} lit={litCake === b.id} />
                <div className="min-w-0 flex-1">
                  <p className="dl-display truncate text-[21px] leading-[1.15]">{b.name}</p>
                  <p className="mt-1 text-[12.5px] text-[var(--dl-ink-2)]">{birthdayLabel(addDays(todayKey, b.daysLeft), b)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="dl-display text-[30px] leading-none" style={{ color: `var(--dl-tone-${cakeTone(b)})` }}>
                    <CountUp value={b.daysLeft} />
                  </p>
                  <p className="text-[11px] font-semibold text-[var(--dl-ink-3)]">{b.daysLeft === 1 ? "day" : "days"}</p>
                </div>
              </motion.button>
              <button
                type="button"
                aria-label={`Edit: ${b.name}'s birthday`}
                title="Edit"
                onClick={() => setEditing({ kind: "birthday", id: b.id })}
                className="shrink-0 cursor-pointer rounded-md p-1.5 text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              </div>
              <button
                type="button"
                aria-expanded={giftsShown(b.id)}
                aria-label={`Gift ideas: ${b.name}`}
                onClick={() => setGiftsOpen((open) => ({ ...open, [b.id]: !giftsShown(b.id) }))}
                className="mb-2 flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-1 text-[12px] font-semibold text-[var(--dl-ink-2)] hover:text-[var(--dl-primary)] pointer-coarse:min-h-11"
              >
                <Gift className="h-3.5 w-3.5" />
                {b.gifts.length ? plural(b.gifts.length, "gift idea") : "Add gift ideas"}
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${giftsShown(b.id) ? "rotate-180" : ""}`} />
              </button>
              {giftsShown(b.id) && (
                <div className="mb-3">
                  <GiftIdeas birthday={b} />
                </div>
              )}
              </div>
            ))}
          </div>
          {!nextBirthday && (
            <EmptyLine action={{ label: "Add a birthday", onClick: () => setEditing({ kind: "birthday" }) }}>
              No birthdays added yet.
            </EmptyLine>
          )}
        </div>
      </div>

      {/* Shared lists + keep in touch */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className={CARD}>
          <CardHead
            icon={ShoppingBasket}
            tone="sun"
            title="Shared lists"
            sub={
              <Sub>
                {!list.length
                  ? "Chores and shopping, together"
                  : listLeft
                    ? `${listLeft} left on the ${tab} list`
                    : `All done on the ${tab} list`}
              </Sub>
            }
            right={
              <div
                role="tablist"
                aria-label="Which list"
                className="flex rounded-full border p-1"
                style={{ borderColor: "var(--dl-line)", background: "var(--dl-surface-2)" }}
              >
                {LIST_TABS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => setTab(t)}
                    className="relative h-7 cursor-pointer rounded-full px-3 text-[12px] font-semibold capitalize transition-colors"
                    style={{ color: tab === t ? "var(--dl-on-fill)" : "var(--dl-ink-2)" }}
                  >
                    {tab === t && (
                      <motion.span
                        layoutId="dl-family-list"
                        className="absolute inset-0 rounded-full"
                        style={{ background: "var(--dl-fill)" }}
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      />
                    )}
                    <span className="relative">{t}</span>
                  </button>
                ))}
              </div>
            }
          />
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              addSharedListItem(tab, draft, person.id);
              setDraft("");
            }}
          >
            <button
              type="button"
              title={`For ${person.name}. Tap to change`}
              aria-label={`Assigned to ${person.name}. Change person`}
              onClick={() => setAssignee((i) => (i + 1) % family.length)}
              className="shrink-0 cursor-pointer rounded-full transition-transform hover:scale-110"
            >
              <motion.span
                key={person.id}
                className="block"
                initial={{ rotateY: 90 }}
                animate={{ rotateY: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 18 }}
              >
                <Avatar member={person} size={38} ring />
              </motion.span>
            </button>
            <input
              ref={draftInput}
              className="dl-input min-w-0 flex-1"
              placeholder={tab === "chores" ? "Add a chore…" : "Add to the shop…"}
              aria-label={`Add to ${tab}`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" aria-label="Add" disabled={!draft.trim()} className="dl-btn dl-btn-primary w-10 px-0">
              <Plus className="h-4 w-4" />
            </button>
          </form>
          {!list.length && (
            <EmptyLine
              className="mt-3"
              action={{ label: tab === "chores" ? "Add a chore" : "Add an item", onClick: () => draftInput.current?.focus() }}
            >
              Nothing on the {tab} list yet
            </EmptyLine>
          )}
          <div className="mt-3 divide-y divide-[var(--dl-line)]">
            <AnimatePresence initial={false} mode="popLayout">
              {listRows.map((item) => {
                const who = memberById(item.assigneeId);
                return (
                  <motion.div
                    layout="position"
                    key={item.id}
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="group/row flex min-h-[52px] items-center gap-3 py-2"
                  >
                    <button
                      type="button"
                      className="dl-check"
                      data-on={item.done}
                      aria-label={`${item.text}: mark ${item.done ? "not done" : "done"}`}
                      onClick={(e) => {
                        if (!item.done) triggerBurst(e, "Done", 760);
                        toggleSharedListItem(item.id);
                      }}
                    >
                      {item.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </button>
                    <button
                      type="button"
                      aria-label={`Rename ${item.text}`}
                      title="Rename"
                      onClick={() => setOpenList({ list: tab, rename: item.id })}
                      className={`min-h-9 min-w-0 flex-1 cursor-text truncate rounded-lg text-left text-[14px] font-medium pointer-coarse:min-h-11 ${
                        item.done ? "text-[var(--dl-ink-3)] line-through" : ""
                      }`}
                    >
                      {item.text}
                    </button>
                    <span
                      className="hidden text-[11.5px] font-semibold sm:inline"
                      style={{ color: `var(--dl-tone-${who.tone})` }}
                    >
                      {who.name}
                    </span>
                    <Avatar member={who} size={26} />
                    <button
                      type="button"
                      aria-label={`Delete ${item.text}`}
                      onClick={() => removeSharedListItem(item.id)}
                      className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] transition-[opacity,color,background-color] duration-150 group-hover/row:opacity-100 hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-coral)] focus-visible:opacity-100 [@media(hover:hover)]:opacity-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
          <button
            type="button"
            onClick={() => setOpenList({ list: tab })}
            className="dl-btn dl-btn-ghost dl-btn-sm mt-3 self-start pointer-coarse:min-h-11"
          >
            <ListChecks className="h-3.5 w-3.5" />
            Open the whole list
          </button>
        </div>

        <div className={CARD}>
          <CardHead
            icon={Phone}
            tone="green"
            title="Keep in touch"
            sub={
              <Sub>
                {!state.contacts.length ? "No one to call yet." : overdue ? `${overdue} would love a call` : "All caught up"}
              </Sub>
            }
            right={
              <button type="button" aria-label="Add a contact" onClick={() => setEditing({ kind: "contact" })} className="dl-btn dl-btn-sm dl-btn-ghost">
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            }
          />
          <div className="flex flex-1 flex-wrap content-center items-center justify-center gap-3 py-5">
            {contacts.map((c) => {
              const size = Math.round(68 + 30 * Math.min(2.2, callRatio(c)));
              const since = c.daysSince === 0 ? "today" : plural(c.daysSince, "day");
              return (
                <motion.div
                  key={c.id}
                  layout="position"
                  transition={{ type: "spring", stiffness: 320, damping: 32 }}
                  className="relative shrink-0"
                >
                <motion.button
                  type="button"
                  title={`Tap when you've called ${c.name}`}
                  aria-label={`${c.name}, ${c.daysSince === 0 ? "called today" : `${since} since a call`}. Mark as called`}
                  initial={false}
                  animate={{ width: size, height: size }}
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.9 }}
                  transition={{ type: "spring", stiffness: 240, damping: 16 }}
                  onClick={(e) => {
                    const bubble = e.currentTarget;
                    const focused = document.activeElement === bubble;
                    triggerBurst(e, `Called ${c.name}`, 760);
                    callContact(c.id);
                    // Moving to the end of the row can drop the keyboard's place
                    if (focused) requestAnimationFrame(() => bubble.focus({ preventScroll: true }));
                  }}
                  className={`relative flex shrink-0 cursor-pointer flex-col items-center justify-center rounded-full text-white ${
                    callRatio(c) >= 1 ? "dl-call-pulse" : ""
                  }`}
                  style={{ background: toneGradient(c.tone) }}
                >
                  <span className="pointer-events-none absolute top-[12%] left-[22%] h-[22%] w-[30%] rounded-full bg-white/30" />
                  <span className="relative px-1 text-center text-[12.5px] leading-tight font-semibold">{c.name}</span>
                  <span className="relative flex items-center gap-0.5 text-[11px] text-white/85">
                    {since}
                    {c.daysSince === 0 && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                </motion.button>
                <button
                  type="button"
                  aria-label={`Edit: ${c.name}`}
                  title="Edit"
                  onClick={() => setEditing({ kind: "contact", id: c.id })}
                  className="absolute -top-1 -right-1 cursor-pointer rounded-full border border-[var(--dl-line)] bg-[var(--dl-surface)] p-1.5 text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                </motion.div>
              );
            })}
          </div>
          {demo && state.contacts.some((c) => /^c\d$/.test(c.id)) && (
            <button
              type="button"
              title="Demo: move time forward three days"
              onClick={() => advanceContactsDays(3)}
              className="dl-btn dl-btn-ghost dl-btn-sm self-center"
            >
              Skip 3 days ahead
            </button>
          )}
        </div>
      </div>

      {/* Plants */}
      <div className={CARD}>
        <CardHead
          icon={Sprout}
          tone="green"
          title="Plants"
          sub={
            <Sub>
              {!state.plants.length
                ? "No plants yet."
                : thirsty
                  ? `${thirsty} thirsty. Tap a pot to water it.`
                  : "Everyone's had a drink."}
            </Sub>
          }
          right={
            <>
              {demo && state.plants.some((p) => /^pl\d$/.test(p.id)) && (
              <button
                type="button"
                title="Demo: two days pass"
                onClick={() => advancePlantsDays(2)}
                className="dl-btn dl-btn-ghost dl-btn-sm"
              >
                Two days pass
              </button>
              )}
              <button type="button" aria-label="Add a plant" onClick={() => setEditing({ kind: "plant" })} className="dl-btn dl-btn-sm dl-btn-ghost">
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </>
          }
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {state.plants.map((p) => (
            <PlantTile key={p.id} plant={p} onWater={() => waterPlant(p.id)} onEdit={() => setEditing({ kind: "plant", id: p.id })} />
          ))}
        </div>
      </div>

      {/* Who helped most + chore wheel */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className={CARD}>
          <CardHead
            icon={ChartColumn}
            tone="blue"
            title="Who helped most"
            sub={
              jobs ? (
                <Sub>
                  <span className="font-semibold" style={{ color: `var(--dl-tone-${leader.tone})` }}>
                    {leader.name}
                  </span>{" "}
                  {leader.name === "You" ? "are" : "is"} leading this week
                </Sub>
              ) : (
                <Sub>{allTime ? "No jobs yet this week" : "No jobs passed on yet"}</Sub>
              )
            }
            right={
              <span className="text-right text-[12.5px] font-semibold text-[var(--dl-ink-2)] tabular-nums">
                <CountUp value={jobs} /> this week
                <span className="block text-[11px] text-[var(--dl-ink-3)]">{allTime} in all</span>
              </span>
            }
          />
          <div className="mt-auto pt-6">
            <div className="relative flex h-[160px] items-end gap-3 sm:gap-4">
              {/* The demo's target: nobody else has set one */}
              {demo && (
                <div
                  className="pointer-events-none absolute right-0 left-0 border-t border-dashed"
                  style={{ bottom: `${(6 / chartMax) * 100}%`, borderColor: "var(--dl-line-2)" }}
                >
                  <span className="absolute -top-2.5 right-0 bg-[var(--dl-surface)] pl-1 text-[10.5px] font-semibold text-[var(--dl-ink-3)]">
                    goal 6
                  </span>
                </div>
              )}
              {family.map((m, i) => (
                <div
                  key={m.id}
                  className="relative flex h-full min-w-0 flex-1 items-end justify-center"
                  onMouseEnter={() => setHelper(m.id)}
                  onMouseLeave={() => setHelper(null)}
                >
                  <AnimatePresence>
                    {helper === m.id && (
                      <motion.span
                        className="pointer-events-none absolute left-1/2 z-10 rounded-lg px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap text-white shadow-lg"
                        style={{ bottom: `calc(${(helped(m) / chartMax) * 100}% + 8px)`, background: "var(--dl-solid)", x: "-50%" }}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, transition: { duration: 0.1 } }}
                        transition={{ duration: 0.15 }}
                      >
                        {m.name} · {plural(helped(m), "job")}
                      </motion.span>
                    )}
                  </AnimatePresence>
                  <motion.div
                    className="relative w-full max-w-[64px] overflow-hidden rounded-t-[16px] rounded-b-[6px]"
                    style={{
                      background: toneGradient(m.tone),
                      filter: helper && helper !== m.id ? "saturate(0.5) opacity(0.55)" : "none",
                      transition: "filter 0.25s",
                    }}
                    initial={{ height: 0 }}
                    whileInView={{ height: `${(helped(m) / chartMax) * 100}%` }}
                    viewport={{ once: true }}
                    transition={{ type: "spring", stiffness: 140, damping: 17, delay: i * 0.08 }}
                  >
                    <span className="pointer-events-none absolute -top-4 -right-4 h-10 w-10 rounded-full bg-white/20" />
                    <span className="dl-display absolute inset-x-0 top-2 text-center text-[22px] text-white">
                      {helped(m)}
                    </span>
                  </motion.div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-3 sm:gap-4">
              {family.map((m) => (
                <div
                  key={m.id}
                  className="flex min-w-0 flex-1 flex-col items-center gap-1"
                  onMouseEnter={() => setHelper(m.id)}
                  onMouseLeave={() => setHelper(null)}
                >
                  <motion.div
                    animate={{ y: helper === m.id ? -5 : 0, scale: helper === m.id ? 1.1 : 1 }}
                    transition={{ type: "spring", stiffness: 420, damping: 14 }}
                  >
                    <Avatar member={m} size={36} ring={helper === m.id} />
                  </motion.div>
                  <span className="max-w-full truncate text-[11.5px] font-semibold text-[var(--dl-ink-2)]">{m.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <ChoreWheel family={family} chores={openChores} onGive={giveChore} />
      </div>

      <JobForm
        open={job}
        onClose={() => setJob(null)}
        // A row, or the Add button's whole line, has come or gone: focus what is there
        onRowsChanged={() =>
          requestAnimationFrame(() =>
            (addJobButton.current ?? document.querySelector<HTMLElement>('[aria-label="Add a family member"]'))?.focus()
          )
        }
      />
      <SelfForm open={selfOpen} name={memberById(SELF_ID).name} onClose={() => setSelfOpen(false)} />
      <ListDrawer open={openList} family={family} assigneeId={person.id} onClose={() => setOpenList(null)} />
    </ViewRoot>
  );
}

function MemberTile({
  member,
  index,
  up,
  toDo,
  onEdit,
}: {
  member: FamilyMember;
  index: number;
  up: number;
  toDo: number;
  onEdit: () => void;
}) {
  const [tilt, setTilt] = useState<{ x: number; y: number } | null>(null);
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 22, delay: 0.1 + index * 0.06 }}
    >
      <div
        className="relative h-full rounded-2xl transition-transform duration-200 ease-out"
        style={{
          transform: tilt
            ? `perspective(700px) rotateX(${(0.5 - tilt.y) * 14}deg) rotateY(${(tilt.x - 0.5) * 14}deg)`
            : "perspective(700px)",
        }}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setTilt({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height });
        }}
        onMouseLeave={() => setTilt(null)}
      >
        <div
          className="flex h-full flex-col items-center rounded-2xl px-3 pt-4 pb-3 text-center"
          style={{ background: `var(--dl-soft-${member.tone})` }}
        >
          <div className="anim-floaty" style={{ animationDelay: `${index * -1.2}s` }}>
            <Avatar member={member} size={56} ring />
          </div>
          <p className="dl-display mt-3 text-[21px] leading-none">{member.name}</p>
          <p className="mt-1 text-[12px] text-[var(--dl-ink-3)]">{member.role}</p>
          <p
            className="mt-2.5 text-[11.5px] font-semibold tabular-nums"
            style={{ color: `var(--dl-tone-${member.tone})` }}
          >
            {up} up · {toDo} to do
          </p>
        </div>
        <span
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-200"
          style={{
            opacity: tilt ? 1 : 0,
            background: `radial-gradient(180px circle at ${(tilt?.x ?? 0.5) * 100}% ${(tilt?.y ?? 0.5) * 100}%, var(--dl-glow), transparent 60%)`,
          }}
        />
        <button
          type="button"
          aria-label={`Edit: ${member.name}`}
          title="Edit"
          onClick={onEdit}
          className="absolute top-0.5 right-0.5 cursor-pointer rounded-md p-1.5 text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </div>
    </motion.div>
  );
}

const CANDLES = ["#3451e8", "#e5486a", "#0e9f6e", "#7c5cff", "#1d8fe1"];
const SPRINKLES = ["#3451e8", "#0e9f6e", "#ffc53d", "#7c5cff", "#1d8fe1"];

function CakeArt({ tone, lit }: { tone: ToneKey; lit: boolean }) {
  return (
    <svg viewBox="0 0 120 100" className="h-[92px] w-[110px] shrink-0" aria-hidden="true">
      <ellipse cx="60" cy="92" rx="52" ry="6" fill="#0e1530" opacity="0.08" />
      <rect x="14" y="60" width="92" height="30" rx="8" fill="#fff4f7" />
      <path
        d="M14 66 q 11.5 10 23 0 t 23 0 t 23 0 t 23 0 L 106 60 L 14 60 Z"
        fill={`var(--dl-tone-${tone})`}
      />
      <rect x="24" y="40" width="72" height="22" rx="7" fill="#ffffff" />
      <path d="M24 46 q 9 8 18 0 t 18 0 t 18 0 t 18 0 L 96 40 L 24 40 Z" fill="#ffd25e" />
      {SPRINKLES.map((c, i) => (
        <circle key={c} cx={26 + i * 18} cy="78" r="2.4" fill={c} />
      ))}
      {CANDLES.map((c, i) => {
        const x = 34 + i * 13;
        return (
          <g key={c}>
            <rect x={x - 2.5} y="22" width="5" height="18" rx="2" fill={c} />
            <rect x={x - 2.5} y="26" width="5" height="2" fill="#fff" opacity="0.7" />
            <rect x={x - 2.5} y="32" width="5" height="2" fill="#fff" opacity="0.7" />
            <path d={`M${x} 21 L ${x} 18`} stroke="#3b4466" strokeWidth="1" />
            <g
              style={{
                opacity: lit ? 1 : 0,
                transform: lit ? "scale(1)" : "scale(0.2)",
                transformOrigin: `${x}px 19px`,
                transition: `opacity 0.15s ${i * 0.06}s, transform 0.3s cubic-bezier(0.34,1.56,0.64,1) ${i * 0.06}s`,
              }}
            >
              <g className="anim-flame" style={{ animationDelay: `${i * -0.17}s` }}>
                <ellipse cx={x} cy="12" rx="5" ry="8" fill="#ffd977" opacity="0.45" />
                <path
                  d={`M${x} 4 C ${x + 4} 10, ${x + 3.5} 16, ${x} 17 C ${x - 3.5} 16, ${x - 4} 10, ${x} 4 Z`}
                  fill="#ffb02e"
                />
                <path
                  d={`M${x} 9 C ${x + 2} 12, ${x + 1.8} 15, ${x} 16 C ${x - 1.8} 15, ${x - 2} 12, ${x} 9 Z`}
                  fill="#fff3c4"
                />
              </g>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

const POT: Record<PlantItem["kind"], string> = {
  monstera: "#e5486a",
  cactus: "#3451e8",
  fern: "#ffc53d",
  snake: "#7c5cff",
};
const FERN_FRONDS = [-50, -28, -8, 12, 32, 52];
const FERN_LEAVES = [40, 49, 58, 67, 76, 85];
const SNAKE_LEAVES = [
  { x: 44, top: 22, rot: -6 },
  { x: 56, top: 10, rot: -2 },
  { x: 68, top: 16, rot: 4 },
  { x: 78, top: 30, rot: 9 },
  { x: 38, top: 36, rot: -10 },
];

function Leaves({ kind, a, b }: { kind: PlantItem["kind"]; a: string; b: string }) {
  if (kind === "monstera") {
    return (
      <>
        <g stroke={a} strokeWidth="3" fill="none">
          <path d="M60 96 C 58 70, 40 56, 26 54" />
          <path d="M60 96 C 62 66, 80 50, 96 50" />
          <path d="M60 96 C 60 70, 60 50, 58 34" />
        </g>
        <path d="M26 54 C 8 50, 6 30, 22 26 C 34 22, 44 40, 26 54 Z" fill={a} />
        <path d="M96 50 C 112 44, 114 24, 98 22 C 84 20, 78 40, 96 50 Z" fill={b} />
        <path d="M58 34 C 40 30, 42 8, 58 6 C 74 8, 76 30, 58 34 Z" fill={a} />
        <path
          d="M20 38 L 28 40 M 100 34 L 92 38 M 52 18 L 58 22 M 64 18 L 58 22"
          stroke="#ffffff"
          strokeWidth="2"
          opacity="0.5"
        />
      </>
    );
  }
  if (kind === "cactus") {
    return (
      <>
        <rect x="48" y="34" width="24" height="64" rx="12" fill={a} />
        <path d="M48 64 C 34 64, 32 54, 32 44 C 32 38, 40 38, 40 44 L 40 56 L 48 56" fill={b} />
        <path d="M72 58 C 86 58, 88 48, 88 40 C 88 34, 80 34, 80 40 L 80 50 L 72 50" fill={b} />
        {[40, 52, 64, 76, 88].map((y) => (
          <path key={y} d={`M54 ${y} l -3 -2 M66 ${y + 4} l 3 -2`} stroke="#ffffff" strokeWidth="1.2" opacity="0.7" />
        ))}
        <circle cx="60" cy="32" r="5" fill="#f0607e" />
      </>
    );
  }
  if (kind === "fern") {
    return (
      <>
        {FERN_FRONDS.map((rot) => (
          <g key={rot} transform={`rotate(${rot} 60 96)`}>
            <path d="M60 96 C 60 70, 62 50, 60 28" stroke={a} strokeWidth="2.5" fill="none" />
            {FERN_LEAVES.map((y, i) => {
              const left = i % 2 === 0;
              const x = left ? 54 : 66;
              return (
                <ellipse
                  key={y}
                  cx={x}
                  cy={y}
                  rx="6"
                  ry="3"
                  fill={left ? a : b}
                  transform={`rotate(${left ? -25 : 25} ${x} ${y})`}
                />
              );
            })}
          </g>
        ))}
      </>
    );
  }
  return (
    <>
      {SNAKE_LEAVES.map(({ x, top, rot }, i) => (
        <g key={x} transform={`rotate(${rot} ${x} 96)`}>
          <path
            d={`M${x - 6} 96 C ${x - 8} 70, ${x - 4} ${top + 10}, ${x} ${top} C ${x + 4} ${top + 10}, ${x + 8} 70, ${x + 6} 96 Z`}
            fill={i % 2 === 0 ? a : b}
          />
          <path d={`M${x} ${top + 14} L ${x} 92`} stroke="#d8e9a8" strokeWidth="1.5" opacity="0.7" />
        </g>
      ))}
    </>
  );
}

function PlantTile({ plant, onWater, onEdit }: { plant: PlantItem; onWater: () => void; onEdit: () => void }) {
  const [pouring, setPouring] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const dry = plant.daysUntilWater <= 0;
  // Droops a little on the day it runs dry, then more for every day it waits
  const droop = dry ? Math.min(1, 0.4 - plant.daysUntilWater / plant.everyDays) : 0;
  const pot = POT[plant.kind];

  return (
    <div className="relative">
    <motion.button
      type="button"
      aria-label={`Water ${plant.name}`}
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.96 }}
      onClick={(e) => {
        triggerBurst(e, "Glug glug", 730);
        onWater();
        setPouring(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setPouring(false), 1000);
      }}
      className="relative flex h-full w-full cursor-pointer flex-col items-center rounded-[22px] px-2 pt-3 pb-3 text-center transition-colors"
      style={{ background: dry ? "var(--dl-thirsty)" : "var(--dl-surface-2)" }}
    >
      <div className="dl-plant-sway" style={{ animationDelay: "0.8s" }}>
        <svg viewBox="0 0 120 140" className="h-[130px] w-[112px]" aria-hidden="true">
          <ellipse cx="60" cy="134" rx="34" ry="5" fill="#0e1530" opacity="0.08" />
          <g
            className="dl-leaves"
            style={{
              transformOrigin: "60px 96px",
              transform: `rotate(${14 * droop}deg) scaleY(${1 - 0.18 * droop})`,
              filter: `saturate(${1 - 0.5 * droop})`,
            }}
          >
            <Leaves kind={plant.kind} a={dry ? "#8fae6e" : "#4e9a5a"} b={dry ? "#a3bd7f" : "#6fb56f"} />
          </g>
          <path d="M34 96 L 86 96 L 80 132 Q 79 134 76 134 L 44 134 Q 41 134 40 132 Z" fill={pot} />
          <rect x="30" y="92" width="60" height="10" rx="4" fill={pot} />
          <rect x="30" y="92" width="60" height="4" rx="2" fill="#ffffff" opacity="0.25" />
          <path d="M46 108 L 44 126" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.3" />
          <ellipse cx="60" cy="94" rx="27" ry="3" fill={dry ? "#a58a6a" : "#5d4634"} />
          {pouring &&
            [44, 54, 64, 74].map((x, i) => (
              <path
                key={x}
                className="dl-water-drop"
                style={{ animationDelay: `${i * 0.14}s` }}
                d={`M${x} 8 C ${x + 4} 14, ${x + 4} 18, ${x} 18 C ${x - 4} 18, ${x - 4} 14, ${x} 8 Z`}
                fill="#5ec8ff"
              />
            ))}
        </svg>
      </div>
      <p className="dl-display mt-1 text-[21px] leading-none">{plant.name}</p>
      <p className="mt-1 text-[11.5px] font-semibold" style={{ color: dry ? "var(--dl-coral)" : "var(--dl-ink-3)" }}>
        {dry ? "Thirsty!" : `Water in ${plural(plant.daysUntilWater, "day")}`}
      </p>
      <div className="mt-2 h-1.5 w-[80%] overflow-hidden rounded-full bg-[var(--dl-line)]">
        <div
          className="h-full rounded-full transition-[width] duration-700"
          style={{
            background: "linear-gradient(90deg, #5ec8ff, #1d8fe1)",
            width: `${Math.max(0, Math.min(1, plant.daysUntilWater / plant.everyDays)) * 100}%`,
          }}
        />
      </div>
      <span className="mt-1.5 flex items-center gap-1 text-[10.5px] text-[var(--dl-ink-3)]">
        <Droplets className="h-3 w-3" />
        {plant.everyDays === 1 ? "every day" : `every ${plant.everyDays} days`}
      </span>
    </motion.button>
      <button
        type="button"
        aria-label={`Edit: ${plant.name}`}
        title="Edit"
        onClick={onEdit}
        className="absolute top-2 right-2 cursor-pointer rounded-md p-1.5 text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function ChoreWheel({
  family,
  chores,
  onGive,
}: {
  family: FamilyMember[];
  /** The open shared chores, one slice each. */
  chores: SharedListItem[];
  onGive: (chore: SharedListItem, member: FamilyMember) => void;
}) {
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  // The chore's id and words, not its place in the list: the list can change under the wheel
  const [pick, setPick] = useState<{ id: string; chore: string; member: string; slices: SharedListItem[] } | null>(null);
  const [given, setGiven] = useState(false);
  const member = pick && family.find((m) => m.id === pick.member);
  const chore = pick && chores.find((c) => c.id === pick.id);
  const ready = chores.length >= 2;
  // The wheel stays as it was spun until the next spin, so the pointer keeps naming the result:
  // giving a chore away puts it back at the top of the list
  const slices = pick && ready ? pick.slices : chores;
  const slice = 360 / Math.max(1, slices.length);

  const spin = () => {
    if (spinning || !ready) return;
    const at = Math.floor(Math.random() * chores.length);
    // Land somewhere inside the slice, never on the line between two
    const width = 360 / chores.length;
    const stop = at * width + width * (0.2 + Math.random() * 0.6);
    setAngle((a) => a - (a % 360) + 360 * 5 + (360 - stop));
    setPick({ id: chores[at].id, chore: chores[at].text, member: family[Math.floor(Math.random() * family.length)].id, slices: chores });
    setGiven(false);
    setSpinning(true);
  };

  return (
    <div className={CARD}>
      <CardHead
        icon={RefreshCw}
        tone="violet"
        title="Chore wheel"
        sub={<Sub>Let the wheel decide</Sub>}
      />
      <div className="relative mx-auto mt-4 w-full max-w-[240px]">
        <motion.svg
          viewBox="0 0 30 26"
          aria-hidden="true"
          className="absolute top-[-6px] left-1/2 z-10 -ml-[14px] h-[24px] w-[28px] drop-shadow"
          style={{ transformOrigin: "50% 10%" }}
          animate={spinning ? { rotate: [0, -16, 0] } : { rotate: 0 }}
          transition={spinning ? { duration: 0.18, repeat: Infinity } : { duration: 0.2 }}
        >
          <path d="M3 2 L 27 2 L 15 24 Z" fill="var(--dl-ink)" />
        </motion.svg>
        <motion.svg
          viewBox="0 0 220 220"
          className="block w-full"
          role="img"
          aria-label={`Wheel with ${plural(slices.length, "chore")}`}
          initial={false}
          animate={{ rotate: angle }}
          transition={{ duration: 3.4, ease: [0.12, 0.8, 0.16, 1] }}
          onAnimationComplete={() => {
            if (!spinning) return;
            setSpinning(false);
            triggerBurst(document.getElementById("dl-wheel-hub"), pick?.chore ?? "", 820);
          }}
        >
          <circle cx="110" cy="110" r="108" fill="var(--dl-surface)" stroke="var(--dl-line)" strokeWidth="2" />
          {!ready && <circle cx="110" cy="110" r="100" fill="var(--dl-surface-2)" />}
          {ready &&
            slices.map((c, i) => {
              const from = onWheel(i * slice, 100);
              const to = onWheel((i + 1) * slice, 100);
              return (
                <path
                  key={c.id}
                  d={`M110 110 L ${from.x} ${from.y} A 100 100 0 0 1 ${to.x} ${to.y} Z`}
                  fill={`var(--dl-tone-${wheelTone(i, slices.length)})`}
                  opacity={i % 2 ? 0.88 : 1}
                />
              );
            })}
          {/* After every slice, so that no slice paints over the end of a long name */}
          {ready &&
            slices.length <= MAX_WHEEL_LABELS &&
            slices.map((c, i) => {
              const mid = (i + 0.5) * slice;
              const at = onWheel(mid, 68);
              // Along the spoke, where there is room for a sentence
              return (
                <text
                  key={c.id}
                  x={at.x}
                  y={at.y}
                  fill="var(--dl-surface)"
                  fontSize={slices.length > 10 ? 8 : 9.5}
                  fontWeight="700"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  // Turned over on the left half, so no name reads upside down
                  transform={`rotate(${mid > 180 ? mid + 90 : mid - 90} ${at.x} ${at.y})`}
                >
                  {onSlice(c.text)}
                </text>
              );
            })}
          {ready &&
            slices.map((c, i) => {
              const dot = onWheel(i * slice, 103);
              return <circle key={c.id} cx={dot.x} cy={dot.y} r="3" fill="var(--dl-surface)" />;
            })}
        </motion.svg>
        <button
          id="dl-wheel-hub"
          type="button"
          aria-label="Spin the chore wheel"
          disabled={spinning || !ready}
          onClick={spin}
          className="absolute top-1/2 left-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[13px] font-bold text-white shadow-lg transition-transform hover:scale-110 active:scale-95 disabled:cursor-default disabled:opacity-50 disabled:hover:scale-100"
          style={{ background: "var(--dl-ai)" }}
        >
          Spin
        </button>
      </div>
      <div className="mt-4 min-h-[64px]" aria-live="polite">
        {pick && member && !spinning && (given || chore) ? (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 20 }}
            className="flex items-center gap-3 rounded-2xl p-3"
            style={{ background: "var(--dl-primary-soft)" }}
          >
            <Avatar member={member} size={36} />
            <p className="min-w-0 flex-1 text-[13.5px] leading-snug">
              <span className="font-semibold">{pick.chore}</span> goes to{" "}
              <span className="font-semibold">{member.name}</span>
            </p>
            <button
              type="button"
              disabled={given || chore?.assigneeId === member.id}
              aria-label={`Give ${pick.chore} to ${member.name}`}
              onClick={() => {
                if (!chore) return;
                onGive(chore, member);
                setGiven(true);
              }}
              className="dl-btn dl-btn-primary dl-btn-sm shrink-0 pointer-coarse:min-h-[44px]"
            >
              {given || chore?.assigneeId === member.id ? <Check className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
              {given ? "Done" : chore?.assigneeId === member.id ? "Theirs" : "Give"}
            </button>
          </motion.div>
        ) : (
          <p className="pt-3 text-center text-[12.5px] text-[var(--dl-ink-3)]">
            {spinning ? "Round and round it goes…" : ready ? `${chores.length} chores on the wheel` : "Add two chores to spin"}
          </p>
        )}
      </div>
    </div>
  );
}
