"use client";

import React, { useEffect, useRef, useState } from "react";
import { CalendarPlus, Check, Pencil, Play, Plus, Sparkles } from "lucide-react";
import { Breathing } from "@/components/practice/Breathing";
import { Editor, type NewMove } from "@/components/practice/Editor";
import { History } from "@/components/practice/History";
import { MovePic } from "@/components/practice/MovePic";
import { Player } from "@/components/practice/Player";
import { RoutinePicker } from "@/components/practice/RoutinePicker";
import { usePlayer } from "@/components/practice/usePlayer";
import { atClock, moveChips, randomPart } from "@/components/practice/words";
import { SceneBanner } from "@/components/scene/SceneBanner";
import { PracticeMotif } from "@/components/scene/motifs/practice";
import { DrawerShell, ViewRoot } from "@/components/shared/Drawers";
import type { Routine } from "@/lib/practice/catalog";
import { chooseRoutine, useRoutine } from "@/lib/practice/open";
import {
  addBlock,
  addRoutineMove,
  addStarter,
  finishPractice,
  gapFor,
  practiceBlock,
  removeBlock,
  removeMoves,
  removeRoutineMove,
  restoreRoutineMove,
  ROUTINE_NAME,
  routineList,
  routineMinutes,
  shiftRoutineMove,
  starterMoves,
  todaysPractice,
  updateMove,
} from "@/lib/practice/routines";
import { practiceBlockId } from "@/lib/practice/session";
import { prefsOf } from "@/lib/planner-docs";
import { INITIAL_STATE } from "@/lib/seed";
import { usePlanner } from "@/lib/store";
import "@/components/practice/practice.css";

export function PracticeView() {
  const { state, demo, owner, change, showToast, setActiveView } = usePlanner();
  const routine = useRoutine();
  const { moves, sample } = routineList(state, routine, demo);
  const [editing, setEditing] = useState(false);
  const { playing, now, ...player } = usePlayer(owner);
  const addForm = useRef<HTMLDivElement>(null);
  const [focusAdd, setFocusAdd] = useState(false);
  const startButton = useRef<HTMLButtonElement>(null);
  // Start was pressed for this routine while another one is paused
  const [asked, setAsked] = useState<Routine | null>(null);

  const name = ROUTINE_NAME[routine];
  const minutes = moves.length ? routineMinutes(routine, moves) : 0;
  const onDay = todaysPractice(state, routine);
  const unfinished = playing && playing.session.phase !== "done" ? playing : null;
  const line = !moves.length
    ? "No moves yet"
    : onDay
      ? onDay.done
        ? `Done today at ${atClock(onDay.startMin)}`
        : `On your day at ${atClock(onDay.startMin)}`
      : `${moves.length} ${moves.length === 1 ? "move" : "moves"}, about ${minutes} min`;

  useEffect(() => {
    if (!focusAdd || !editing) return;
    addForm.current?.querySelector<HTMLInputElement>('form[aria-label="Add a move"] input')?.focus();
    setFocusAdd(false);
  }, [focusAdd, editing]);

  // A finished session goes on the day once, whether it ran out here or after a reload
  const { recorded } = player;
  useEffect(() => {
    if (!playing || playing.recorded || playing.session.phase !== "done" || state === INITIAL_STATE) return;
    const { session, blockId, startedAt } = playing;
    const began = new Date(startedAt);
    const startMin = Math.floor((began.getHours() * 60 + began.getMinutes()) / 15) * 15;
    const block = practiceBlock(blockId, session.routine, session.moves, startMin);
    change((s) => finishPractice(s, block));
    recorded();
  }, [playing, state, change, recorded]);

  const start = () => {
    // A paused session is picked up again; another routine's is ended only on a second press
    if (unfinished?.session.routine === routine) return player.reopen();
    if (unfinished && asked !== routine) return setAsked(routine);
    setAsked(null);
    player.start(routine, moves, onDay && !onDay.done ? onDay.id : practiceBlockId(routine, randomPart()));
  };

  const closePlayer = () => {
    player.close();
    // The button that opened it may be gone (the paused card, a reload): not the top of the page
    requestAnimationFrame(() => {
      // Still on the body, or on a button of the drawer that is sliding away
      const at = document.activeElement;
      if (!at || at === document.body || at.closest("[aria-modal]")) startButton.current?.focus();
    });
  };

  const putOnDay = () => {
    const at = new Date();
    const { dayFrom, dayTo } = prefsOf(state);
    const block = gapFor(
      state,
      routine,
      moves,
      practiceBlockId(routine, randomPart()),
      at.getHours() * 60 + at.getMinutes(),
      { from: dayFrom, to: dayTo },
    );
    if (!block) {
      showToast({ title: "No free gap left today", subtitle: `Planning hours end at ${atClock(dayTo)}.`, tone: "coral", icon: "heart" });
      return;
    }
    change((s) => addBlock(s, block));
    showToast({
      title: `${name} is on your day`,
      subtitle: `At ${atClock(block.startMin)}, ${block.durationMin} min.`,
      tone: "green",
      icon: "check",
      action: { label: "Undo", run: () => change((s) => removeBlock(s, block.id)) },
    });
  };

  const addStarterRoutine = () => {
    const added = starterMoves(routine, randomPart);
    change((s) => addStarter(s, routine, added));
    showToast({
      title: "Starter routine added",
      subtitle: `${added.length} moves. Change any of them.`,
      tone: "green",
      icon: "check",
      action: { label: "Undo", run: () => change((s) => removeMoves(s, routine, added.map((m) => m.id))) },
    });
  };

  const add = (move: NewMove) => {
    const id = `${routine}-${randomPart()}`;
    change((s) => addRoutineMove(s, routine, demo, { id, ...move }));
  };

  const remove = (id: string) => {
    const result = removeRoutineMove(state, routine, demo, id);
    if (!result) return;
    change((s) => removeRoutineMove(s, routine, demo, id)?.state ?? null);
    const gone = moves.find((m) => m.id === id);
    showToast({
      title: "Move removed",
      subtitle: gone?.name ?? "",
      tone: "ink",
      icon: "check",
      action: { label: "Undo", run: () => change((s) => restoreRoutineMove(s, result.removed)) },
    });
  };

  const addFirst = () => {
    setEditing(true);
    setFocusAdd(true);
  };

  return (
    <ViewRoot>
      <SceneBanner
        title="Practice"
        line={line}
        control={<RoutinePicker value={routine} onChange={chooseRoutine} />}
        motif={PracticeMotif}
      />

      {unfinished && !unfinished.open && (
        <div className="dl-card flex flex-wrap items-center justify-between gap-3 p-4" role="status">
          <p className="text-[14px] font-semibold text-[var(--dl-ink)]">
            {ROUTINE_NAME[unfinished.session.routine]} is paused.
            {asked === routine && unfinished.session.routine !== routine && ` Press start again to end it and begin ${name.toLowerCase()}.`}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={player.reopen} className="dl-btn dl-btn-primary h-11">Resume</button>
            <button type="button" onClick={player.end} className="dl-btn dl-btn-ghost h-11">End it</button>
          </div>
        </div>
      )}

      {moves.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button ref={startButton} type="button" onClick={start} className="dl-btn dl-btn-primary h-11 px-6">
            <Play className="h-4 w-4" aria-hidden="true" />
            Start {name === "Home workout" ? "home workout" : name.toLowerCase()}
          </button>
          {onDay && !onDay.done ? (
            <button type="button" onClick={() => setActiveView("today")} className="dl-btn dl-btn-ghost h-11">
              <Check className="h-4 w-4" aria-hidden="true" />
              On your day at {atClock(onDay.startMin)}
            </button>
          ) : (
            <button type="button" onClick={putOnDay} className="dl-btn dl-btn-ghost h-11">
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Put it on my day
            </button>
          )}
          <button type="button" aria-pressed={editing} onClick={() => setEditing((e) => !e)} className="dl-btn dl-btn-ghost h-11">
            {editing ? <Check className="h-4 w-4" aria-hidden="true" /> : <Pencil className="h-4 w-4" aria-hidden="true" />}
            {editing ? "Done editing" : "Edit routine"}
          </button>
          {sample && <p className="basis-full text-[12.5px] text-[var(--dl-ink-3)] sm:ml-2 sm:basis-auto">A sample routine. Changing it saves your own copy.</p>}
        </div>
      )}

      <div ref={addForm}>
        {editing ? (
          <Editor
            key={routine}
            moves={moves}
            onEdit={(id, edit) => change((s) => updateMove(s, routine, demo, id, edit))}
            onShift={(id, by) => change((s) => shiftRoutineMove(s, routine, demo, id, by))}
            onRemove={remove}
            onAdd={add}
          />
        ) : moves.length ? (
          <ol aria-label={`${name} moves`} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {moves.map((move, i) => (
              <li key={move.id} className="dl-card flex min-w-0 flex-col overflow-hidden">
                <MovePic src={move.pic} className="aspect-square w-full" />
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <h2 className="text-[14px] font-semibold leading-snug text-[var(--dl-ink)] [overflow-wrap:anywhere]">
                    <span className="text-[var(--dl-ink-3)] tabular-nums">{i + 1}. </span>
                    {move.name}
                  </h2>
                  <ul className="flex flex-wrap gap-1" aria-label="How much">
                    {moveChips(move).map((chip) => (
                      <li key={chip} className="dl-chip dl-chip-grey">{chip}</li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="dl-card flex flex-col items-center gap-3 px-5 py-10 text-center">
            <h2 className="dl-display text-[26px] text-[var(--dl-ink)]">Your {name.toLowerCase()} routine is empty</h2>
            <p className="max-w-[420px] text-[14px] text-[var(--dl-ink-2)]">
              Start from eight moves and change what you like, or write your own.
              {routine === "gym" && " The Health page shows the same list."}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={addStarterRoutine} className="dl-btn dl-btn-primary h-11">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Use the starter routine
              </button>
              <button type="button" onClick={addFirst} className="dl-btn dl-btn-ghost h-11">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add a move
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Breathing />
        <History state={state} />
      </div>

      <DrawerShell open={!!playing?.open} label={`${playing ? ROUTINE_NAME[playing.session.routine] : name} player`} width={560} onClose={closePlayer}>
        {playing && (
          <Player
            session={playing.session}
            now={now}
            onToggle={player.toggle}
            onNext={player.next}
            onBack={player.back}
            onClose={closePlayer}
            onToday={() => {
              player.close();
              setActiveView("today");
            }}
          />
        )}
      </DrawerShell>
    </ViewRoot>
  );
}
