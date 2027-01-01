"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Cloud, CloudRain, Moon, RefreshCw, Sun, Sunrise, Sunset, type LucideIcon } from "lucide-react";
import { formatTimeHHMMSS, usePlanner } from "@/lib/store";
import type { SceneMode, WeatherMode } from "@/lib/types";
import { useNow } from "@/lib/useNow";

const TIMES: { id: SceneMode; label: string; icon: LucideIcon }[] = [
  { id: "dawn", label: "Dawn", icon: Sunrise },
  { id: "day", label: "Day", icon: Sun },
  { id: "dusk", label: "Dusk", icon: Sunset },
  { id: "night", label: "Night", icon: Moon },
];
const WEATHER: { id: WeatherMode; label: string; icon: LucideIcon }[] = [
  { id: "clear", label: "Clear", icon: Sun },
  { id: "cloudy", label: "Cloudy", icon: Cloud },
  { id: "rain", label: "Rain", icon: CloudRain },
];

/* It ticks by itself, so the rest of the scene does not have to */
function Clock() {
  const time = formatTimeHHMMSS(useNow(1000));
  return (
    <span suppressHydrationWarning>
      {time.slice(0, 5)}
      <span className="opacity-60">{time.slice(5)}</span>
    </span>
  );
}

function Item({
  label,
  name = label,
  icon: Icon,
  checked,
  onPick,
}: {
  label: string;
  name?: string;
  icon: LucideIcon;
  checked: boolean;
  onPick: (e: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      aria-label={name}
      title={name}
      tabIndex={-1}
      onClick={onPick}
      className="dl-scene-item"
    >
      <Icon className="h-4 w-4" />
      <span aria-hidden="true">{label}</span>
    </button>
  );
}

/** The clock pill, and the menu it opens: time of day, weather and theme. */
export function SceneMenu({
  scene,
  liveScene,
  onScene,
  icon: PillIcon,
  weatherText,
}: {
  scene: SceneMode;
  liveScene: SceneMode;
  /** null goes back to following the clock. */
  onScene: (scene: SceneMode | null) => void;
  icon: LucideIcon;
  weatherText: string;
}) {
  const { state, change, toggleTheme } = usePlanner();
  const [open, setOpen] = useState(false);
  const pill = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const live = scene === liveScene;

  const items = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
  const close = () => {
    setOpen(false);
    pill.current?.focus({ preventScroll: true });
  };
  const pick = (run: () => void) => () => {
    run();
    close();
  };

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (root.current?.contains(e.target as Node)) return;
      setOpen(false);
      // A box or button that took the focus keeps it; otherwise it goes back to the pill
      const at = document.activeElement;
      if (!at || at === document.body || root.current?.contains(at)) pill.current?.focus({ preventScroll: true });
    };
    // After the press, so where the focus went is already known
    document.addEventListener("click", outside, true);
    return () => document.removeEventListener("click", outside, true);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === "Tab") return setOpen(false);
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? (at + 1) % all.length
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
        ? (at <= 0 ? all.length : at) - 1
        : e.key === "Home"
        ? 0
        : e.key === "End"
        ? all.length - 1
        : null;
    if (to === null) return;
    e.preventDefault();
    all[to]?.focus();
  };

  const name = `Time of day and weather: ${live ? "Auto" : TIMES.find((t) => t.id === scene)?.label}, ${weatherText}`;

  return (
    <div ref={root} data-no-burst className="sm:relative" onKeyDown={onKeyDown}>
      <button
        ref={pill}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={name}
        title={name}
        onClick={() => setOpen(!open)}
        className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 text-[13px] font-semibold tabular-nums text-white backdrop-blur-md transition-[background-color,transform] duration-150 hover:bg-white/25 active:scale-[0.97] sm:h-10"
      >
        <PillIcon className="h-4 w-4" />
        <Clock />
        <ChevronDown className="h-3.5 w-3.5 opacity-85" />
      </button>

      {open && (
        <div ref={menu} role="menu" aria-label="Scene" className="dl-scene-menu">
          <div role="group" aria-label="Time of day">
            <p aria-hidden="true" className="dl-scene-head">Time of day</p>
            <div className="grid grid-cols-5 gap-1">
              <Item label="Auto" icon={RefreshCw} checked={live} onPick={pick(() => onScene(null))} />
              {TIMES.map((t) => (
                <Item
                  key={t.id}
                  label={t.label}
                  name={t.id === liveScene ? `${t.label} (now)` : t.label}
                  icon={t.icon}
                  checked={!live && t.id === scene}
                  onPick={pick(() => onScene(t.id))}
                />
              ))}
            </div>
          </div>
          <div role="group" aria-label="Weather">
            <p aria-hidden="true" className="dl-scene-head">
              Weather <span className="font-normal opacity-75">· {weatherText}</span>
            </p>
            <div className="grid grid-cols-3 gap-1">
              {WEATHER.map((w) => (
                <Item
                  key={w.id}
                  label={w.label}
                  icon={w.icon}
                  checked={state.weather === w.id}
                  onPick={pick(() => change((s) => (s.weather === w.id ? null : { ...s, weather: w.id })))}
                />
              ))}
            </div>
          </div>
          <div role="group" aria-label="Theme">
            <p aria-hidden="true" className="dl-scene-head">Theme</p>
            <div className="grid grid-cols-2 gap-1">
              {(["light", "dark"] as const).map((theme) => (
                <Item
                  key={theme}
                  label={theme === "light" ? "Light" : "Dark"}
                  icon={theme === "light" ? Sun : Moon}
                  checked={state.theme === theme}
                  onPick={(e) => {
                    close();
                    if (state.theme !== theme) toggleTheme(e);
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
