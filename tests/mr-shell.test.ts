/*
 * The shell's windows: the real components with a few lines of React and a
 * stand-in page, since there is no browser here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* ---------- React ---------- */
type Props = Record<string, unknown> & { children?: unknown; className?: string };
interface Box {
  tag: string;
  props: Props;
  parent: Box | null;
  kids: (Box | string)[];
  focus(): void;
  closest(selector: string): Box | null;
  querySelector(selector: string): Box | null;
  querySelectorAll(selector: string): Box[];
}
interface Unit {
  slots: unknown[];
  seen: number;
}

const react = vi.hoisted(() => {
  const at = { units: new Map<string, Unit>(), unit: null as Unit | null, i: 0, dirty: false };
  const effects: (() => void)[] = [];
  const effect = (f: () => void | (() => void), deps?: unknown[]) => {
    const { slots } = at.unit!;
    const k = at.i++;
    const old = slots[k] as { deps?: unknown[]; clean?: () => void } | undefined;
    if (old && deps && deps.every((d, j) => Object.is(d, old.deps?.[j]))) return;
    const cell: { deps?: unknown[]; clean?: () => void; next?: () => void } = { deps, clean: old?.clean };
    slots[k] = cell;
    cell.next = () => (cell.clean = f() ?? undefined);
    effects.push(() => old?.clean?.());
    late.push(() => cell.next!());
  };
  const late: (() => void)[] = [];
  const hooks = {
    useState(init: unknown) {
      const { slots } = at.unit!;
      const k = at.i++;
      if (!(k in slots)) slots[k] = typeof init === "function" ? (init as () => unknown)() : init;
      const set = (v: unknown) => {
        const next = typeof v === "function" ? (v as (old: unknown) => unknown)(slots[k]) : v;
        if (!Object.is(next, slots[k])) at.dirty = true;
        slots[k] = next;
      };
      return [slots[k], set];
    },
    useRef(v: unknown) {
      const k = at.i++;
      return (at.unit!.slots[k] ??= { current: v });
    },
    useCallback: (f: unknown) => (at.i++, f),
    useMemo: (f: () => unknown) => (at.i++, f()),
    useDeferredValue: (v: unknown) => v,
    useEffect: effect,
    useLayoutEffect: effect,
  };
  return { at, effects, late, hooks };
});
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  const mock = { ...real, ...react.hooks };
  return { ...mock, default: mock };
});
vi.mock("react-dom", () => ({ createPortal: (children: unknown) => children }));
vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: Props) => children,
  MotionConfig: ({ children }: Props) => children,
  motion: { div: "div", button: "button", aside: "aside" },
  useReducedMotion: () => false,
}));

/* ---------- the planner ---------- */
const planner = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
vi.mock("@/lib/store", () => ({
  usePlanner: () => planner.now,
  PlannerProvider: ({ children }: Props) => children,
}));
vi.mock("@/lib/notify", async (original) => {
  const real = await original<typeof import("../src/lib/notify")>();
  return { ...real, useNotifyPrefs: () => real.DEFAULT_PREFS };
});

import React from "react";
import { WeeklyReviewModal } from "../src/components/shell/WeeklyReviewModal";
import { CloseDayModal } from "../src/components/shell/Modals";
import { createInitialState } from "../src/lib/seed";

/* ---------- the page ---------- */
const TODAY = "2026-12-26";
const nothing = () => {};
let boxes: Map<string, Box>;
let page: Box;
let root: () => unknown;
let onWindow: { type: string; run: (e: unknown) => void; capture: boolean }[];
let doc: Record<string, unknown> & { activeElement: Box };

/** Understands what the shell asks for: tags, [attribute="value"] and :not(). */
function fits(box: Box, selector: string): boolean {
  return selector.split(/,\s*(?![^(]*\))/).some((one) => {
    const nots = [...one.matchAll(/:not\(([^)]+)\)/g)].map((m) => m[1]);
    const rest = one.replace(/:not\([^)]+\)/g, "");
    const tag = rest.match(/^[a-z]+/)?.[0];
    if (tag && tag !== box.tag) return false;
    const attribute = (text: string) =>
      [...text.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)].every(([, name, value]) => {
        const key = name === "tabindex" ? "tabIndex" : name;
        const has = key === "tabIndex" || key.startsWith("aria-") ? box.props[key] !== undefined : Boolean(box.props[key]);
        return has && (value === undefined || String(box.props[key]) === value);
      });
    return attribute(rest) && nots.every((not) => !attribute(not));
  });
}
const inside = (box: Box): Box[] =>
  box.kids.flatMap((kid) => (typeof kid === "string" ? [] : [kid, ...inside(kid)]));
const text = (box: Box): string => box.kids.map((kid) => (typeof kid === "string" ? kid : text(kid))).join("");
const has = (box: Box, name: string) => (box.props.className ?? "").split(/\s+/).includes(name);

function newBox(tag: string): Box {
  const box: Box = {
    tag,
    props: {},
    parent: null,
    kids: [],
    focus: () => {
      if (box === page || inside(page).includes(box)) doc.activeElement = box;
    },
    closest: (selector) => (fits(box, selector) ? box : (box.parent?.closest(selector) ?? null)),
    querySelector: (selector) => box.querySelectorAll(selector)[0] ?? null,
    querySelectorAll: (selector) => inside(box).filter((b) => fits(b, selector)),
  };
  return box;
}

function draw() {
  const { at, effects, late } = react;
  let turn = 0;
  do {
    at.dirty = false;
    if (++turn > 20) throw new Error("never settles");
    const seen = new Set<string>();
    const refs: (() => void)[] = [];
    const grow = (el: unknown, path: string, parent: Box): (Box | string)[] => {
      if (el === null || el === undefined || typeof el === "boolean") return [];
      if (Array.isArray(el)) {
        const key = (c: unknown, k: number) => ((c as { key?: string } | null)?.key ? `$${(c as { key: string }).key}` : k);
        return el.flatMap((c, k) => grow(c, `${path}.${key(c, k)}`, parent));
      }
      if (typeof el !== "object") return [String(el)];
      const { type, props } = el as { type: unknown; props: Props };
      if (typeof type === "function") {
        const here = `${path}/${type.name}`;
        seen.add(here);
        const unit = at.units.get(here) ?? { slots: [], seen: 0 };
        at.units.set(here, unit);
        at.unit = unit;
        at.i = 0;
        const from = late.length;
        const out = type(props);
        const own = late.splice(from);
        const kids = grow(out, here, parent);
        late.push(...own); // children's effects run first
        return kids;
      }
      if (typeof type !== "string") return grow(props?.children, `${path}~`, parent);
      const here = `${path}<${type}`;
      const box = boxes.get(here) ?? newBox(type);
      boxes.set(here, box);
      seen.add(here);
      Object.assign(box, { props, parent });
      box.kids = grow(props.children, here, box);
      const ref = props.ref as { current: unknown } | undefined;
      if (ref) refs.push(() => (ref.current = box));
      return [box];
    };
    page.kids = grow(root(), "", page);
    refs.forEach((set) => set());
    for (const path of boxes.keys()) if (!seen.has(path)) boxes.delete(path);
    if (doc.activeElement !== page && !inside(page).includes(doc.activeElement)) doc.activeElement = page;
    for (const [path, unit] of at.units) {
      if (seen.has(path)) continue;
      at.units.delete(path);
      unit.slots.forEach((cell) => (cell as { clean?: () => void } | undefined)?.clean?.());
    }
    effects.splice(0).forEach((clean) => clean());
    late.splice(0).forEach((run) => run());
  } while (at.dirty);
}
const show = (component: unknown, props: Props = {}) => {
  root = () => React.createElement(component as React.FC, props);
  draw();
};
const find = (selector: string, words?: string | RegExp) => {
  const hit = page.querySelectorAll(selector).find((b) => words === undefined || text(b).match(words));
  if (!hit) throw new Error(`nothing fits ${selector} ${words ?? ""}`);
  return hit;
};
const click = (box: Box) => {
  (box.props.onClick as (e: unknown) => void)({ stopPropagation: nothing });
  draw();
};
/** The key event's way through the page: window, React's handlers, then the planner's own listener. */
function press(key: string, extra: Record<string, unknown> = {}) {
  let stopped = false;
  const e = {
    key,
    ...extra,
    target: doc.activeElement,
    nativeEvent: {},
    defaultPrevented: false,
    preventDefault: () => (e.defaultPrevented = true),
    stopPropagation: () => (stopped = true),
  };
  const go = (capture: boolean) =>
    [...onWindow].filter((l) => l.type === "keydown" && l.capture === capture).forEach((l) => l.run(e));
  go(true);
  for (let box: Box | null = doc.activeElement; box && !stopped; box = box.parent) {
    (box.props.onKeyDown as ((e: unknown) => void) | undefined)?.(e);
  }
  if (!stopped) go(false);
  draw();
  return e;
}
/** Keys that reached the planner's shortcuts. */
let shortcuts: string[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 26, 12));
  react.at.units.clear();
  boxes = new Map();
  page = newBox("body");
  onWindow = [];
  shortcuts = [];
  doc = {
    activeElement: page,
    body: page,
    hidden: false,
    querySelector: (selector: string) => page.querySelector(selector),
    getElementById: () => null,
  };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", {
    addEventListener: (type: string, run: (e: unknown) => void, capture = false) => onWindow.push({ type, run, capture }),
    removeEventListener: (type: string, run: (e: unknown) => void, capture = false) => {
      onWindow = onWindow.filter((l) => l.type !== type || l.run !== run || l.capture !== capture);
    },
  });
  onWindow.push({ type: "keydown", capture: false, run: (e) => shortcuts.push((e as { key: string }).key) });
  planner.now = { state: createInitialState(TODAY), todayKey: TODAY, saveWeeklyReview: nothing, toggleMilestone: nothing };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("windows taller than the screen", () => {
  it("keeps the weekly review's header and footer in view and scrolls the middle", () => {
    show(WeeklyReviewModal, { open: true, onClose: nothing });
    const next = find("button", /^Next$/);
    const footer = next.parent!;
    const card = footer.parent!;
    const [header, body] = card.kids as Box[];
    expect(has(card, "flex") && has(card, "flex-col") && has(card, "max-h-full")).toBe(true);
    expect(inside(header)).toContain(find('button[aria-label="Close"]'));
    expect([has(header, "shrink-0"), has(footer, "shrink-0")]).toEqual([true, true]);
    expect([has(body, "min-h-0"), has(body, "overflow-y-auto")]).toEqual([true, true]);
  });

  it("scrolls Close the day on a phone held sideways", () => {
    planner.now = { ...planner.now, closeDayOpen: true, setCloseDayOpen: nothing };
    show(CloseDayModal);
    const save = find("button", /rest$/);
    let card = save;
    while (!has(card, "max-w-[680px]")) card = card.parent!;
    expect([has(card, "overflow-y-auto"), has(card, "max-h-[calc(100dvh-24px)]")]).toEqual([true, true]);
  });
});

/** A button on the page, and next to it the window it opens. */
function Opener({ children }: Props) {
  return React.createElement(
    React.Fragment,
    null,
    React.createElement("button", { type: "button", id: "opener" }),
    children as React.ReactNode,
  );
}
const showFromButton = (component: unknown, props: Props = {}) => {
  show(Opener);
  find("button").focus();
  root = () => React.createElement(Opener, null, React.createElement(component as React.FC, props));
  draw();
};
const dialog = () => find('[aria-modal="true"]');
const focused = () => doc.activeElement;

describe("windows over the page", () => {
  const windows: [string, () => { close: ReturnType<typeof vi.fn>; hide: () => void }][] = [
    [
      "Close the day",
      () => {
        const close = vi.fn();
        planner.now = { ...planner.now, closeDayOpen: true, setCloseDayOpen: close };
        showFromButton(CloseDayModal);
        return { close, hide: () => ((planner.now = { ...planner.now, closeDayOpen: false }), draw()) };
      },
    ],
    [
      "Weekly review",
      () => {
        const close = vi.fn();
        const at = { open: true };
        const Review = () => React.createElement(WeeklyReviewModal, { open: at.open, onClose: close });
        showFromButton(Review);
        return { close, hide: () => ((at.open = false), draw()) };
      },
    ],
  ];
  for (const [name, open] of windows) {
    it(`${name}: keeps N and Cmd+K from opening a window behind it`, () => {
      open();
      expect(dialog().props["aria-label"]).toBe(name);
      expect(dialog().props.role).toBe("dialog");
      expect(inside(dialog())).toContain(focused());
      press("n");
      press("k", { metaKey: true });
      press("k", { ctrlKey: true });
      expect(shortcuts).toEqual([]);
    });

    it(`${name}: Escape closes it alone and gives the focus back`, () => {
      const { close, hide } = open();
      press("Escape");
      expect(close).toHaveBeenCalledOnce();
      expect(shortcuts).toEqual([]);
      hide();
      expect(focused().props.id).toBe("opener");
    });
  }

  it("lets a space typed too early do nothing, instead of closing the window", () => {
    windows[0][1]();
    expect(focused().tag).toBe("h2");
  });

  it("reaches the text box with Tab, and stays inside", () => {
    windows[0][1]();
    const stops = Array.from({ length: 8 }, () => (press("Tab"), focused()));
    expect(stops.map((b) => b.tag)).toContain("textarea");
    expect(stops.every((b) => inside(dialog()).includes(b))).toBe(true);
  });
});
