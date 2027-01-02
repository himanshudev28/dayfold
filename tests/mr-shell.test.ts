/*
 * The shell's windows: the real components with a few lines of React and a
 * stand-in page, since there is no browser here.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* ---------- React ---------- */
type Props = Record<string, unknown> & { children?: unknown; className?: string };
interface Box {
  tag: string;
  props: Props;
  parent: Box | null;
  kids: (Box | string)[];
  value: string;
  style: Record<string, string>;
  setSelectionRange(): void;
  contains(other: Box): boolean;
  focus(): void;
  blur(): void;
  scrollTo(): void;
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
    useId: () => `id${at.i++}`,
    useSyncExternalStore: (_: unknown, get: () => unknown) => (at.i++, get()),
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
  motion: { div: "div", button: "button", aside: "aside", li: "li" },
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
/** The PDFs that do not fit, and how often copying was tried. */
const files = vi.hoisted(() => ({ failed: [] as string[], copies: 0 }));
vi.mock("@/lib/books/db", () => ({
  copyFiles: async () => (files.copies++, files.failed),
  countFiles: async () => 0,
}));

vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "" }), Instrument_Serif: () => ({ variable: "" }) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
// The app's frame alone: these parts are not what is tested here
vi.mock("@/components/shell/AppRail", async (original) => ({ ...(await original<object>()), AppRail: () => null }));
vi.mock("@/components/shell/DayNotesSidebar", () => ({ DayNotesSidebar: () => null }));
vi.mock("@/components/shell/Pwa", () => ({ PwaLayer: () => null }));
vi.mock("@/lib/push/client", () => ({ PushSync: () => null }));
vi.mock("@/components/shared/ConfettiBurst", () => ({ ConfettiLayer: () => null }));
vi.mock("@/components/shared/Drawers", () => ({ DrawerShell: () => null, BlockDetailDrawer: () => null }));
vi.mock("@/components/shared/ScrollReveal", () => ({ ScrollRevealObserver: () => null }));
vi.mock("@/components/views/TodayView", () => ({ TodayView: () => null }));

import React from "react";
import RootLayout from "../src/app/layout";
import { DayPlannerApp } from "../src/components/DayPlannerApp";
import { WeeklyReviewModal } from "../src/components/shell/WeeklyReviewModal";
import { Dialog } from "../src/components/books/Dialog";
import { AccountPanel, FirstSignInDialog } from "../src/components/shell/Account";
import { prefsOf, setPref } from "../src/lib/planner-docs";
import type { PlannerState } from "../src/lib/types";
import { CloseDayModal, CommandPalette, LiveToast, QuickAddModal } from "../src/components/shell/Modals";
import { createInitialState, INITIAL_STATE } from "../src/lib/seed";

/* ---------- the page ---------- */
const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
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
    value: "",
    style: {},
    setSelectionRange: nothing,
    contains: (other) => other === box || inside(box).includes(other),
    blur: () => {
      doc.activeElement = page;
      for (let b: Box | null = box; b; b = b.parent) {
        const at = b;
        (b.props.onBlur as ((e: unknown) => void) | undefined)?.({ currentTarget: at, relatedTarget: null });
      }
    },
    focus: () => {
      if (box === page || inside(page).includes(box)) doc.activeElement = box;
    },
    scrollTo: nothing,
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
      const ref = props.ref as { current: unknown } | ((box: Box) => void) | undefined;
      if (ref) refs.push(() => (typeof ref === "function" ? ref(box) : (ref.current = box)));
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
  root = () => React.createElement(component as React.FC<Props>, props);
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
  Object.assign(files, { failed: [], copies: 0 });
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
    vi.advanceTimersByTime(3000); // past the winding down
    draw();
    const save = find("button", /^Good night$/);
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
  root = () => React.createElement(Opener, null, React.createElement(component as React.FC<Props>, props));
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
    vi.advanceTimersByTime(3000); // the postcard, and its text box, follow the winding down
    draw();
    const stops = Array.from({ length: 8 }, () => (press("Tab"), focused()));
    expect(stops.map((b) => b.tag)).toContain("textarea");
    expect(stops.every((b) => inside(dialog()).includes(b))).toBe(true);
  });
});

describe("messages while a window is open", () => {
  const toast = { id: "1", title: "Opened your saved planner", subtitle: "It stays on this device.", tone: "sky", icon: "check" };
  const layer = (box: Box) => {
    const z = (b: Box) => (b.props.className ?? "").match(/(?:^|\s)z-\[?(\d+)\]?/)?.[1];
    for (let b: Box | null = box; b; b = b.parent) if ((b.props.className ?? "").includes("fixed") && z(b)) return Number(z(b));
    return 0;
  };
  const popup = () => page.querySelectorAll('[aria-live="polite"]')[0].kids[0] as Box;

  it("puts an answer to what you just did above every window", () => {
    planner.now = { ...planner.now, toast, dismissToast: nothing };
    show(LiveToast);
    // Drawers are at 100, the PDF question over them at 105, the save warning at 110
    expect(layer(popup())).toBeGreaterThan(105);
    expect(layer(popup())).toBeLessThan(110);
  });

  it("shows the question about another PDF over the book's drawer, and under such an answer", () => {
    show(Dialog, { label: "This is a different file", role: "alertdialog", onClose: nothing });
    const question = layer(find('[role="alertdialog"]'));
    planner.now = { ...planner.now, toast, dismissToast: nothing };
    show(LiveToast);
    const drawers = readFileSync(new URL("../src/components/shared/Drawers.tsx", import.meta.url), "utf8");
    const drawer = Number(/`dl fixed inset-0 z-\[(\d+)\]/.exec(drawers)?.[1]);
    expect(drawer).toBeLessThan(question);
    expect(question).toBeLessThan(layer(popup()));
  });

  it("leaves reminders under the windows", () => {
    planner.now = { ...planner.now, toast: null };
    show(LiveToast);
    vi.advanceTimersByTime(22_000);
    draw();
    expect(text(popup())).not.toBe("");
    expect(layer(popup())).toBe(30);
  });

  it("holds reminders back while the weekly review is open", () => {
    planner.now = { ...planner.now, toast: null };
    show(() => [
      React.createElement(WeeklyReviewModal, { key: "review", open: true, onClose: nothing }),
      React.createElement(LiveToast, { key: "toast" }),
    ]);
    vi.advanceTimersByTime(60_000);
    draw();
    expect(popup()).toBeUndefined();
  });
});

describe("the first sign-in question", () => {
  const account = { uid: "alice", name: "Alice", email: "a@x", photo: null };
  const ask = (choose: () => Promise<void>, books: { title: string; fileHash: string }[] = []) => {
    planner.now = {
      ...planner.now,
      account,
      firstSignIn: { hasGuestChanges: true },
      chooseFirstSignIn: choose,
      signOut: async () => ({ ok: true }),
      state: { ...createInitialState(TODAY), books },
    };
    show(FirstSignInDialog);
  };
  const wait = async () => {
    for (let i = 0; i < 10; i++) await vi.advanceTimersByTimeAsync(1);
    draw();
  };

  for (const button of [/^Bring what/, /^Start empty$/]) {
    it(`says so inside the question when the account could not be reached: ${button}`, async () => {
      ask(async () => {});
      expect(page.querySelectorAll('[role="alert"]')).toHaveLength(0);
      click(find("button", button));
      await wait();
      expect(text(find('[role="alert"]'))).toMatch(/could not/i);
      expect(find("button", button).props.disabled).toBe(false);
    });
  }

  it("tries to copy the PDFs again after signing out and in", async () => {
    const choose = vi.fn(async () => {});
    ask(choose, [{ title: "Atlas", fileHash: "h1" }]);
    files.failed = ["h1"];
    click(find("button", /^Bring/));
    await wait();
    expect(text(find('[role="alert"]'))).toContain("Atlas");
    expect(choose).not.toHaveBeenCalled();
    planner.now = { ...planner.now, account: null, firstSignIn: null };
    draw();
    ask(choose, [{ title: "Atlas", fileHash: "h1" }]);
    expect(page.querySelectorAll('[role="alert"]')).toHaveLength(0);
    click(find("button", /^Bring what/));
    await wait();
    expect(files.copies).toBe(2);
  });
});

describe("Quick add and the command palette by keyboard", () => {
  const cases = [
    { name: "Quick add", component: QuickAddModal, open: "quickAddOpen", set: "setQuickAddOpen" },
    { name: "Search and commands", component: CommandPalette, open: "commandOpen", set: "setCommandOpen" },
  ];
  for (const { name, component, open, set } of cases) {
    const start = () => {
      const close = vi.fn();
      planner.now = { ...planner.now, syncStatus: "off", account: null, [open]: true, [set]: close };
      showFromButton(component);
      return close;
    };

    it(`${name}: Tab stays inside, starting in the text box`, () => {
      start();
      expect(dialog().props["aria-label"]).toBe(name);
      expect(focused().tag).toBe("input");
      const stops = Array.from({ length: 40 }, () => (press("Tab"), focused()));
      expect(stops.every((b) => inside(dialog()).includes(b))).toBe(true);
      expect(new Set(stops).size).toBeGreaterThan(1);
      // Results are reached with the arrow keys
      expect(stops.some((b) => b.props.role === "option")).toBe(false);
    });

    it(`${name}: Escape closes it alone and gives the focus back`, () => {
      const close = start();
      press("Escape");
      expect(close).toHaveBeenCalledWith(false);
      expect(shortcuts).toEqual([]);
      planner.now = { ...planner.now, [open]: false };
      draw();
      expect(focused().props.id).toBe("opener");
    });

    it(`${name}: Cmd+K still reaches the planner, which swaps the two windows`, () => {
      start();
      press("k", { metaKey: true });
      expect(shortcuts).toEqual(["k"]);
    });
  }
});

/** The declarations of one rule in globals.css. */
const rule = (selector: string) => css.split(`${selector} {`)[1]?.split("}")[0] ?? "";

describe("typing on an iPhone", () => {
  it("gives every text field the 16px that keeps the page from zooming in, but not the large title", () => {
    const ios = css.split("@supports (-webkit-touch-callout: none) {")[1]?.split("\n}")[0] ?? "";
    expect(ios).toContain(".dl :is(input, textarea, select):not(.dl-display) {");
    expect(ios).toContain("font-size: 16px;");
    // Inside a layer Tailwind's own text sizes would win
    expect(css.lastIndexOf("\n}\n", css.indexOf("@supports (-webkit"))).toBeGreaterThan(css.lastIndexOf("@layer"));
  });
});

describe("dark mode", () => {
  it("fills the weekly review's finished steps in white", () => {
    planner.now = { ...planner.now, state: { ...createInitialState(TODAY), theme: "dark" } };
    show(WeeklyReviewModal, { open: true, onClose: nothing });
    click(find("button", /^Next$/));
    const bars = ["Numbers", "Habits", "Highlights", "Goals", "Next week"].map(
      (step) => (find("button", new RegExp(`^${step}$`)).kids[0] as Box).kids[0] as Box,
    );
    expect(bars.map((b) => (b.props.style as { width: string }).width)).toEqual(["100%", "100%", "0%", "0%", "0%"]);
    // The dark theme turns .bg-white into the colour of a card
    expect(bars.filter((b) => has(b, "bg-white"))).toHaveLength(0);
    expect(bars.every((b) => has(b, "bg-[#fff]"))).toBe(true);
  });

  describe("main buttons", () => {
    const themes = {
      light: { tokens: rule(".dl,\n.dl .dl-light"), rest: ".dl-btn-primary", hover: ".dl-btn-primary:hover:not(:disabled)" },
      dark: {
        tokens: rule('.dl[data-theme="dark"]'),
        rest: '.dl[data-theme="dark"] .dl-btn-primary:not(.dl-light *)',
        hover: '.dl[data-theme="dark"] .dl-btn-primary:hover:not(:disabled):not(.dl-light *)',
      },
    };
    /** Contrast of white text on this colour (WCAG). */
    const underWhite = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
    };
    for (const [theme, { tokens, rest, hover }] of Object.entries(themes)) {
      it(`have readable white labels, resting and pressed: ${theme}`, () => {
        for (const selector of [rest, hover]) {
          // Without a rule of its own the dark theme takes the light one's
          const shared = selector.replace(/^\.dl\[.*?\] /, "").replace(":not(.dl-light *)", "");
          const fill = (rule(selector) || rule(`\n${shared}`)).match(/background: ([^;]+);/)![1];
          const token = fill.match(/^var\((--[\w-]+)\)$/)?.[1];
          const hex = token ? tokens.match(new RegExp(`${token}: (#\\w{6});`))![1] : fill;
          expect(underWhite(hex)).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  });
});

describe("the first paint for someone who chose dark", () => {
  const saved = new Map<string, string>();
  const html = { dataset: {} as Record<string, string> };
  const storage = {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k),
  };
  /** What the browser does with the script at the top of the page. */
  const load = (localStorage: unknown = storage) => {
    const body = (RootLayout({ children: "the app" }) as React.ReactElement<Props>).props.children as React.ReactElement<Props>;
    const [script, app] = body.props.children as [React.ReactElement<{ dangerouslySetInnerHTML: { __html: string } }>, string];
    expect([script.type, app]).toEqual(["script", "the app"]); // it has to come first
    new Function("localStorage", "document", script.props.dangerouslySetInnerHTML.__html)(localStorage, doc);
  };
  const start = (theme: "light" | "dark") => {
    planner.now = { ...planner.now, state: INITIAL_STATE, activeView: "today", selectedBlockId: null };
    show(DayPlannerApp);
    expect(html.dataset.start).toBe(saved.has("dayfold_theme") ? "dark" : undefined); // not yet loaded
    planner.now = { ...planner.now, state: { ...createInitialState(TODAY), theme } };
    draw();
  };

  beforeEach(() => {
    vi.stubGlobal("React", React); // layout.tsx leaves its JSX to Next
    saved.clear();
    html.dataset = {};
    Object.assign(doc, { documentElement: html, querySelectorAll: () => [] });
    Object.assign(page, { setAttribute: nothing });
    Object.assign(window, { localStorage: storage, requestIdleCallback: () => 0, cancelIdleCallback: nothing });
  });

  it("stays dark until the saved planner is on screen, from the second start on", () => {
    load();
    start("dark");
    expect(html.dataset.start).toBeUndefined();
    react.at.units.clear();
    load();
    expect(html.dataset.start).toBe("dark");
    start("dark");
    expect(html.dataset.start).toBeUndefined();
  });

  it("starts light again after going back to light, and for everyone else", () => {
    saved.set("dayfold_theme", "dark");
    load();
    start("light");
    expect(html.dataset.start).toBeUndefined();
    load();
    expect(html.dataset.start).toBeUndefined();
  });

  it("shows the page anyway when the scripts fail or storage is blocked", () => {
    saved.set("dayfold_theme", "dark");
    load();
    expect(html.dataset.start).toBe("dark");
    vi.advanceTimersByTime(4000);
    expect(html.dataset.start).toBeUndefined();
    const blocked = { getItem: () => { throw new Error("blocked"); } };
    expect(() => load(blocked)).not.toThrow();
    expect(html.dataset.start).toBeUndefined();
  });

  it("paints the dark background and hides the light day meanwhile", () => {
    const dark = rule('.dl[data-theme="dark"]').match(/--dl-bg: (#\w{6});/)![1];
    expect(rule('html[data-start="dark"]')).toContain(`background: ${dark};`);
    expect(rule('html[data-start="dark"] .dl')).toContain("visibility: hidden;");
  });
});

describe("the Day notes drawer", () => {
  let wide: { matches: boolean; grow: () => void };
  const updateSticky = vi.fn();
  /** Opened from a button, on a screen where the sidebar is not shown. */
  async function openNotes(more: Record<string, unknown> = {}) {
    const { DayNotesSidebar } = await vi.importActual<typeof import("../src/components/shell/DayNotesSidebar")>(
      "../src/components/shell/DayNotesSidebar",
    );
    const listeners = new Set<() => void>();
    wide = {
      matches: false,
      grow: () => {
        wide.matches = true;
        listeners.forEach((run) => run());
        draw();
      },
    };
    Object.assign(window, {
      matchMedia: (query: string) => ({
        get matches() {
          return query === "(min-width: 80rem)" && wide.matches;
        },
        addEventListener: (_: string, run: () => void) => listeners.add(run),
        removeEventListener: (_: string, run: () => void) => listeners.delete(run),
      }),
    });
    updateSticky.mockClear();
    const set = (open: boolean) => (planner.now = { ...planner.now, notesDrawerOpen: open });
    planner.now = { ...planner.now, notice: null, account: null, firstSignIn: null, updateSticky, setNotesDrawerOpen: set, ...more };
    showFromButton(DayNotesSidebar);
    set(true);
    draw();
  }
  const isOpen = () => page.querySelectorAll('[aria-modal="true"]').length === 1;
  const inDrawer = (selector: string, words?: RegExp) =>
    dialog().querySelectorAll(selector).find((b) => !words || words.test(String(b.props["aria-label"] ?? text(b))))!;
  const startEdit = () => {
    click(inDrawer("button", /^Edit: /));
    expect(focused().props["aria-label"]).toBe("Edit sticky item");
  };

  it("is a dialog with a name, and has the keyboard to itself", async () => {
    await openNotes();
    expect(dialog().props).toMatchObject({ role: "dialog", "aria-label": "Day notes" });
    expect(focused()).toBe(inDrawer('button[aria-label="Close notes"]'));
    expect(find('button[aria-label="Close overlay"]').props.tabIndex).toBe(-1);
    for (let i = 0; i < 40; i++) {
      press("Tab");
      expect(dialog().contains(focused())).toBe(true);
    }
    press("k", { metaKey: true });
    expect(shortcuts).not.toContain("k");
  });

  it("closes with Escape and gives the focus back", async () => {
    await openNotes();
    press("Escape");
    expect([isOpen(), focused().props.id, shortcuts]).toEqual([false, "opener", []]);
  });

  it("lets Escape end an edit in the Sticky list first, without saving it", async () => {
    await openNotes();
    startEdit();
    press("Escape");
    expect([isOpen(), String(focused().props["aria-label"]).slice(0, 5)]).toEqual([true, "Edit:"]);
    expect([updateSticky.mock.calls, shortcuts]).toEqual([[], []]);
    press("Escape");
    expect(isOpen()).toBe(false);
  });

  it("closes where the sidebar is shown instead, and keeps what was being edited", async () => {
    await openNotes();
    startEdit();
    (focused().props.onChange as (e: unknown) => void)({ target: { value: "half typed" } });
    draw();
    wide.grow();
    expect(isOpen()).toBe(false);
    expect(updateSticky).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ text: "half typed" }));
    press("Tab");
    expect(shortcuts).toEqual(["Tab"]); // nobody holds it any more
    // Asked for on a screen that wide already
    planner.now = { ...planner.now, notesDrawerOpen: true };
    draw(); // opens, and is told how wide it is
    draw();
    expect(isOpen()).toBe(false);
  });

  it("leaves the keyboard to the first sign-in question", async () => {
    await openNotes({ firstSignIn: { hasGuestChanges: true } });
    press("Tab");
    expect([isOpen(), shortcuts]).toEqual([true, ["Tab"]]);
  });

  it("keeps a long link in a note inside the panel", async () => {
    const link = `https://example.com/${"a".repeat(200)}`;
    const state = createInitialState(TODAY);
    await openNotes({ state: { ...state, notes: [{ id: "n", time: "09:00", text: link }] } });
    const note = inDrawer("p", /^https:/);
    expect(["min-w-0", "flex-1", "[overflow-wrap:anywhere]"].every((name) => has(note, name))).toBe(true);
  });
});

/* Signed in there is no browser test: the build for it has no Firebase, so no account */
describe("the account window and the name chosen in Settings", () => {
  const account = { uid: "u1", name: "Test Person", email: "test@example.com", photo: "" };
  const open = (mode: string) => {
    const saveName = vi.fn(async () => {});
    const now: Record<string, unknown> & { state: PlannerState } = {
      account,
      mode,
      saveName,
      syncStatus: "saved",
      state: setPref(createInitialState(TODAY), "name", "Kabir"),
      change: (fn: (s: PlannerState) => PlannerState) => (now.state = fn(now.state)),
    };
    planner.now = now;
    show(AccountPanel, { open: true, onClose: nothing });
    return { now, saveName };
  };

  it("shows the chosen name, and a new one is written where Settings reads it", async () => {
    const { now, saveName } = open("own");
    expect(text(find('[id="account-title"]'))).toBe("Kabir");
    click(find("button", /^Change name$/));
    const field = find("input", undefined);
    (field.props.onChange as (e: unknown) => void)({ target: { value: " Asha " } });
    draw();
    (find("form").props.onSubmit as (e: unknown) => void)({ preventDefault: nothing });
    await vi.advanceTimersByTimeAsync(1);
    draw();
    expect(saveName).toHaveBeenCalledWith(" Asha ");
    expect(prefsOf(now.state).name).toBe("Asha");
    expect(text(find('[id="account-title"]'))).toBe("Asha");
  });

  it("takes nothing from the planner behind while the account's is loading", () => {
    open("loading");
    expect(text(find('[id="account-title"]'))).toBe("Test Person");
  });
});
