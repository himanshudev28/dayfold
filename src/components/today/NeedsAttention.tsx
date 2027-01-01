"use client";

import React, { useState } from "react";
import { BellRing, Cake, Check, Flower2, Phone, Plane, ReceiptText, Wrench } from "lucide-react";
import { billDue } from "@/components/views/billDue";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { turnsLabel } from "@/lib/day";
import { formatMoney } from "@/lib/money";
import { usePlanner } from "@/lib/store";
import { cardShown, pageShown } from "@/lib/today/cards";
import "./todayCards.css";
import type { BillItem, BirthdayItem, ContactBubble, PlantItem, SharedListItem, ToneKey, TripItem, ViewId } from "@/lib/types";

/** How many rows show before the rest goes behind the +N pill. */
const ATTENTION_ROWS = 5;

interface AttentionRow {
  id: string;
  /** Whether it waits on you now. */
  due: boolean;
  /** Days until it matters; the lowest comes first. */
  inDays: number;
  title: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: ToneKey;
  view: ViewId;
  done: boolean;
  action?: { label: string; run: (e: React.MouseEvent) => void };
}

export function NeedsAttention() {
  const {
    state,
    waterPlant,
    payBill,
    toggleSharedListItem,
    callContact,
    setActiveView,
    showToast,
    todayKey,
  } = usePlanner();
  const [expanded, setExpanded] = useState(false);
  // A row that was ticked here stays, in its place, for as long as the page is open
  const [ticked, setTicked] = useState<Record<string, number>>({});

  const plantRow = (plant: PlantItem): AttentionRow => {
    const due = plant.daysUntilWater;
    const done = due > 0;
    const late = Math.abs(due);
    return {
      id: plant.id,
      due: !done,
      inDays: due,
      title: `Water ${plant.name}`,
      sub: done
        ? `Watered · next in ${due} ${due === 1 ? "day" : "days"}`
        : late === 0
        ? "Due today"
        : `${late} ${late === 1 ? "day" : "days"} late`,
      icon: Flower2,
      tone: "green",
      view: "family",
      done,
      action: {
        label: "Watered",
        run: (e) => {
          // Watering can't be undone, so a second tap just reassures
          if (done) {
            showToast({
              title: `${plant.name} is happy`,
              subtitle: `Next drink in ${due} ${due === 1 ? "day" : "days"}.`,
              tone: "green",
              icon: "plant",
            });
            return;
          }
          waterPlant(plant.id);
          triggerBurst(e, "Watered! 🌱", 740);
        },
      },
    };
  };

  const billRow = (bill: BillItem): AttentionRow => {
    const { days, label } = billDue(bill, todayKey);
    return {
      id: bill.id,
      due: !bill.paid && days <= 7,
      inDays: days,
      title: `${bill.name} · ${formatMoney(bill.amount)}`,
      sub: bill.paid ? "Paid" : label,
      icon: ReceiptText,
      tone: "sun",
      view: "money",
      done: bill.paid,
      action: {
        label: bill.paid ? "Paid" : "Mark as paid",
        run: (e) => {
          payBill(bill.id);
          if (!bill.paid) triggerBurst(e, "Paid! 💸", 760);
        },
      },
    };
  };

  // A chore has no date: it comes after what is due by tomorrow
  const choreRow = (chore: SharedListItem): AttentionRow => ({
    id: chore.id,
    due: !chore.done,
    inDays: 2,
    title: chore.text,
    sub: chore.done ? "Done" : "Your chore",
    icon: Wrench,
    tone: "violet",
    view: "family",
    done: chore.done,
    action: {
      label: "Done",
      run: (e) => {
        toggleSharedListItem(chore.id);
        if (!chore.done) triggerBurst(e, "Done! ✨", 780);
      },
    },
  });

  const birthdayRow = (person: BirthdayItem): AttentionRow => ({
    id: person.id,
    due: person.daysLeft <= 14,
    inDays: person.daysLeft,
    title: `${person.name}'s birthday${turnsLabel(person)}`,
    sub: person.daysLeft === 0 ? "Today" : `In ${person.daysLeft} ${person.daysLeft === 1 ? "day" : "days"}`,
    icon: Cake,
    tone: "pink",
    view: "family",
    done: false,
  });

  const contactRow = (contact: ContactBubble): AttentionRow => ({
    id: contact.id,
    due: longSilent.includes(contact),
    inDays: 10,
    title: `Call ${contact.name}`,
    sub: contact.daysSince === 0 ? "Caught up today" : `${contact.daysSince} days since you spoke`,
    icon: Phone,
    tone: "coral",
    view: "family",
    done: contact.daysSince === 0,
    action: {
      label: "Called",
      run: (e) => {
        callContact(contact.id);
        triggerBurst(e, "Called! 💕", 760);
      },
    },
  });

  const tripRow = (trip: TripItem): AttentionRow => {
    const toPack = trip.packing.filter((p) => !state.packed[p.id]).length;
    return {
      id: trip.id,
      due: toPack > 0 && trip.daysAway <= 28,
      inDays: trip.daysAway,
      title: `${trip.title}: ${toPack} to pack`,
      sub: trip.daysAway === 0 ? "Today" : `In ${trip.daysAway} ${trip.daysAway === 1 ? "day" : "days"}`,
      icon: Plane,
      tone: "sky",
      view: "plans",
      done: toPack === 0,
    };
  };

  const byDays = (a: { daysAway: number }, b: { daysAway: number }) => a.daysAway - b.daysAway;
  // The two most overdue a call: from two weeks on, or as often as their form says
  const silence = (c: ContactBubble) => c.daysSince / (c.everyDays ?? 14);
  const contacts = [...state.contacts].sort((a, b) => silence(b) - silence(a));
  const longSilent = contacts.filter((c) => silence(c) >= 1).slice(0, 2);
  const place = (row: AttentionRow) => ticked[row.id] ?? row.inDays;
  const rows = [
    ...state.plants.map(plantRow),
    ...state.bills.map(billRow),
    ...state.sharedLists.filter((i) => i.list === "chores" && !state.family.slice(1).some((m) => m.id === i.assigneeId)).map(choreRow),
    ...state.birthdays.map(birthdayRow),
    ...contacts.map(contactRow),
    ...state.trips.filter((t) => t.daysAway >= 0).sort(byDays).slice(0, 1).map(tripRow),
  ]
    // A page that is turned off says nothing here either
    .filter((row) => (row.due || row.id in ticked) && pageShown(state, row.view))
    .sort((a, b) => place(a) - place(b));
  const main = rows.slice(0, ATTENTION_ROWS);
  const more = rows.slice(ATTENTION_ROWS);

  const open = (rows: AttentionRow[]) => rows.filter((r) => !r.done).length;
  const total = open(main) + open(more);

  if (!cardShown(state, "attention")) return null;

  return (
    // With nothing to show it stays compact beside the habits
    <div className={`dl-card p-5 md:p-6 lg:only:col-span-full ${rows.length ? "" : "self-start"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-soft-coral)] text-[var(--dl-coral)]">
            <BellRing className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="dl-label">Needs attention</h2>
            {rows.length > 0 && (
              <p className="text-[13px] text-[var(--dl-ink-2)]">
                {total === 0
                  ? "All clear. Nothing is waiting on you."
                  : `${total} ${total === 1 ? "thing" : "things"} from Money, Family and Plans`}
              </p>
            )}
          </div>
        </div>
        {more.length > 0 && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? "Show fewer" : `Show ${open(more) || "completed"} more`}
            onClick={() => setExpanded((v) => !v)}
            className="shrink-0 rounded-full bg-[var(--dl-soft-ink)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--dl-ink-2)] transition-colors hover:text-[var(--dl-ink)] cursor-pointer"
          >
            {expanded ? "Less" : open(more) > 0 ? `+${open(more)}` : "More"}
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyLine className="mt-4">Nothing needs you right now.</EmptyLine>
      ) : (
        <div className="mt-4 divide-y divide-[var(--dl-line)]">
          {(expanded ? [...main, ...more] : main).map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.id} className="flex items-center justify-between gap-2 py-2.5">
                <button
                  type="button"
                  onClick={() => setActiveView(row.view)}
                  className={`flex min-w-0 flex-1 items-center gap-3 text-left transition-opacity cursor-pointer ${
                    row.done ? "opacity-60" : ""
                  }`}
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
                    style={{
                      background: `var(--dl-soft-${row.tone})`,
                      color: `var(--dl-tone-${row.tone})`,
                    }}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span
                      className={`block truncate text-[14px] font-medium text-[var(--dl-ink)] ${
                        row.done ? "line-through" : ""
                      }`}
                    >
                      {row.title}
                    </span>
                    <span className="block truncate text-[12px] text-[var(--dl-ink-3)]">{row.sub}</span>
                  </span>
                </button>
                {row.action && (
                  <button
                    type="button"
                    aria-pressed={row.done}
                    aria-label={`${row.action.label}: ${row.title}`}
                    onClick={(e) => {
                      setTicked((t) => ({ [row.id]: row.inDays, ...t }));
                      row.action?.run(e);
                    }}
                    className={`inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-[10px] border px-2.5 text-[12.5px] font-medium transition-colors cursor-pointer active:scale-95 ${
                      row.done
                        ? "border-transparent bg-[var(--dl-mint-soft)] text-[var(--dl-mint)]"
                        : "border-[var(--dl-line)] bg-[var(--dl-surface)] text-[var(--dl-ink)] hover:border-[var(--dl-line-2)] hover:bg-[var(--dl-surface-2)]"
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.5} />
                    {row.action.label}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
