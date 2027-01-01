"use client";

import React, { useState } from "react";
import { Bell, Check, CircleAlert, Download, Moon, Palette, Share, Smartphone, Sun, Trash2 } from "lucide-react";
import { CARD, CardHead, PageHead, ViewRoot } from "@/components/shared/Drawers";
import { NUDGE_LOOK } from "@/components/shell/Modals";
import { KINDS, setChannel, setKind, useNotifyPrefs } from "@/lib/notify";
import type { NudgeKind } from "@/lib/nudges";
import { usePhonePush } from "@/lib/push/client";
import { usePlanner } from "@/lib/store";
import { clearAppCache, onPhone, useInstall } from "@/lib/pwa";

const KIND_TEXT: Record<NudgeKind, { name: string; about: string }> = {
  block: { name: "Day plan", about: "What starts soon" },
  task: { name: "To-dos", about: "Tasks still open" },
  bill: { name: "Bills", about: "Payments coming up" },
  birthday: { name: "Birthdays", about: "Coming up soon" },
  water: { name: "Water", about: "Time for a glass" },
  habit: { name: "Habits", about: "Left for today" },
  focus: { name: "Focus", about: "Sessions to go" },
  plant: { name: "Plants", about: "Who needs water" },
};

const APP_SECTION = "settings-app";
const NOTE = "text-[13px] text-[var(--dl-ink-2)]";
const HEADING = "text-[13.5px] font-semibold text-[var(--dl-ink)]";
/** A soft box around one group of controls. */
const TILE = "rounded-2xl bg-[var(--dl-surface-2)] p-3.5";

const messageOf = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "That did not work. Please try again.";

function Switch({
  label,
  on,
  onChange,
  disabled = false,
  busy = false,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  /** Ignores taps but keeps the keyboard focus. */
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      disabled={disabled}
      onClick={() => !busy && onChange(!on)}
      className={`flex h-11 w-14 items-center justify-center rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-[var(--dl-primary)] ${
        disabled ? "cursor-not-allowed opacity-55" : busy ? "cursor-progress opacity-60" : "cursor-pointer"
      }`}
    >
      <span
        className={`flex h-8 w-[52px] items-center rounded-full border-[1.5px] p-[2.5px] transition-colors duration-200 ${
          on
            ? "border-[var(--dl-primary)] bg-[var(--dl-primary)]"
            : "border-[var(--dl-ink-3)] bg-[var(--dl-surface)]"
        }`}
      >
        <span
          className={`h-6 w-6 rounded-full transition-transform duration-200 ${
            on ? "translate-x-5 bg-[#fff]" : "bg-[var(--dl-ink-3)]"
          }`}
        />
      </span>
    </button>
  );
}

/** A switch with the name of its channel under it, when there is more than one. */
function Channel({ caption, children }: { caption: string | false; children: React.ReactNode }) {
  return (
    <span className="flex flex-col items-center">
      {children}
      {caption && (
        <span aria-hidden="true" className="text-[11px] font-semibold text-[var(--dl-ink-3)]">
          {caption}
        </span>
      )}
    </span>
  );
}

function Look() {
  const { state, toggleTheme } = usePlanner();
  return (
    <section aria-label="Look" className={`${CARD} gap-4 sm:flex-row sm:items-center`}>
      <CardHead className="min-w-0 flex-1" icon={Palette} tone="blue" title="Look" sub="Light or dark." />
      <div className="grid grid-cols-2 gap-2 sm:w-[264px] sm:shrink-0">
        {(
          [
            ["light", "Light", Sun],
            ["dark", "Dark", Moon],
          ] as const
        ).map(([theme, name, Icon]) => {
          const on = state.theme === theme;
          return (
            <button
              key={theme}
              type="button"
              aria-pressed={on}
              onClick={(e) => {
                // The event tells the new theme where to open from
                if (!on) toggleTheme(e);
              }}
              className={`flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 text-[14px] font-semibold transition-colors ${
                on
                  ? "border-[var(--dl-primary)] bg-[var(--dl-primary-soft)]"
                  : "border-[var(--dl-line)] hover:border-[var(--dl-line-2)]"
              }`}
            >
              <Icon aria-hidden="true" className="h-4 w-4" />
              {name}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Ink for the words, because coral on white is too faint to read easily. */
function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-2 flex items-start gap-1.5 text-[13px] font-semibold text-[var(--dl-ink)]">
      <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dl-coral)]" />
      {text}
    </p>
  );
}

export function SettingsView() {
  return (
    <ViewRoot>
      <PageHead
        eyebrow="This device"
        title="Settings"
        intro="Choose what Dayfold reminds you about. These choices are kept on this device only."
      />
      <Look />
      <Notifications />
      <div id={APP_SECTION} tabIndex={-1} className="scroll-mt-4 outline-none">
        <AppCard />
      </div>
    </ViewRoot>
  );
}

function Notifications() {
  const prefs = useNotifyPrefs();
  const phone = usePhonePush();
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState("");
  const phoneOn = phone.status === "on";
  const showPhone = phoneOn || phone.status === "off";
  const busy = waiting || phone.busy;
  // The same alerts work in a computer's browser, and then they belong to that computer
  const device = onPhone() ? "Phone" : "Computer";

  const switchPhone = async (on: boolean) => {
    setWaiting(true);
    setProblem("");
    try {
      // First thing in the tap: browsers only ask for permission then
      await (on ? phone.enable() : phone.disable());
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setWaiting(false);
    }
  };

  return (
    <section aria-label="Notifications" className={CARD}>
      <CardHead
        icon={Bell}
        tone="violet"
        title="Notifications"
        sub="Turn each kind on or off."
        className="mb-3"
      />

      {/* On a phone the switches keep to the left of each box, clear of the floating buttons */}
      <div className={`${TILE} flex flex-wrap items-center gap-x-5 gap-y-1`}>
        <p className={HEADING}>All notifications</p>
        <div className="flex gap-2">
          <Channel caption={showPhone && "Website"}>
            <Switch label="All website notifications" on={prefs.site.on} onChange={(on) => setChannel("site", on)} />
          </Channel>
          {showPhone && (
            <Channel caption={device}>
              <Switch label={`All ${device.toLowerCase()} notifications`} on={phoneOn} busy={busy} onChange={(on) => void switchPhone(on)} />
            </Channel>
          )}
        </div>
      </div>
      {showPhone && problem && <Problem text={problem} />}

      <ul className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {KINDS.map((kind) => {
          const { Icon, tone } = NUDGE_LOOK[kind];
          const { name, about } = KIND_TEXT[kind];
          return (
            <li key={kind} className={`${TILE} flex min-w-0 flex-col items-start`}>
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] text-white"
                style={{ background: tone }}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <p className={`mt-2 ${HEADING}`}>{name}</p>
              <p className="flex-1 text-[12px] leading-snug text-[var(--dl-ink-3)]">{about}</p>
              <div className="mt-1 -ml-0.5 flex gap-1">
                <Channel caption={showPhone && "Website"}>
                  <Switch
                    label={`${name}, website`}
                    on={!prefs.site.off.includes(kind)}
                    disabled={!prefs.site.on}
                    onChange={(on) => setKind("site", kind, on)}
                  />
                </Channel>
                {showPhone && (
                  <Channel caption={device}>
                    <Switch
                      label={`${name}, ${device.toLowerCase()}`}
                      on={!prefs.phone.off.includes(kind)}
                      disabled={!phoneOn}
                      onChange={(on) => setKind("phone", kind, on)}
                    />
                  </Channel>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 space-y-2 rounded-2xl bg-[var(--dl-surface-2)] p-3.5">
        <p className={NOTE}>
          <strong className="font-semibold text-[var(--dl-ink)]">Website</strong> means pop-ups while Dayfold is open,
          from 8:00 to 22:00, never during a focus session.
        </p>
        {phone.status !== "unavailable" && (
          <p className={NOTE} role="status">
            <strong className="font-semibold text-[var(--dl-ink)]">{device}</strong>{" "}
            <PhoneNote status={phone.status} phone={device === "Phone"} />
          </p>
        )}
      </div>
    </section>
  );
}

function PhoneNote({ status, phone }: { status: ReturnType<typeof usePhonePush>["status"]; phone: boolean }) {
  if (status === "signin")
    return <>alerts need an account. {phone ? "Tap More, then “Account and sign in”." : "Sign in from the person icon in the menu."}</>;
  if (status === "blocked")
    return (
      <>
        alerts are blocked. Allow notifications for Dayfold in {phone ? "your phone’s settings" : "your browser’s site settings"},
        then come back.
      </>
    );
  if (status === "install")
    return (
      <>
        alerts need the installed app.{" "}
        <button
          type="button"
          onClick={() => {
            const section = document.getElementById(APP_SECTION);
            section?.scrollIntoView({ block: "start" });
            section?.focus({ preventScroll: true });
          }}
          className="cursor-pointer font-semibold text-[var(--dl-primary-2)] hover:underline"
        >
          See the App section
        </button>
      </>
    );
  return phone ? (
    <>means alerts on this phone, also when Dayfold is closed. They can come up to 30 minutes late.</>
  ) : (
    <>means alerts on this computer while your browser is running. They can come up to 30 minutes late.</>
  );
}

const IOS_STEPS = [
  <>
    Tap Share <Share aria-hidden="true" className="inline h-4 w-4 align-[-3px]" /> in the browser.
  </>,
  <>Choose “Add to Home Screen”.</>,
  <>Open Dayfold from the new icon.</>,
];

const MENU_STEPS = [
  <>Open your browser&apos;s menu.</>,
  <>Choose “Install app”, “Add to Home screen” or “Add to Dock”. Firefox on a computer may not offer it.</>,
  <>Open Dayfold from the new icon.</>,
];

function AppCard() {
  const { installed, way, install } = useInstall();
  const [cache, setCache] = useState<"idle" | "busy" | "done">("idle");
  const [problem, setProblem] = useState("");
  const [installProblem, setInstallProblem] = useState("");

  const clear = async () => {
    if (cache === "busy") return;
    setCache("busy");
    setProblem("");
    try {
      await clearAppCache();
      setCache("done");
    } catch (error) {
      setCache("idle");
      setProblem(messageOf(error));
    }
  };

  // Only Chrome and Edge let a page open the install window; elsewhere the button shows how to do it
  const [showSteps, setShowSteps] = useState(false);
  const steps = !installed && way !== "prompt" && showSteps;
  const start = () => {
    setInstallProblem("");
    if (way === "prompt") install().catch((error) => setInstallProblem(messageOf(error)));
    else setShowSteps(!showSteps);
  };

  return (
    <section aria-label="App" className={CARD}>
      <CardHead
        icon={Smartphone}
        tone="blue"
        title="App"
        sub="Dayfold on this device."
      />
      <div className="grid gap-3 md:grid-cols-2">
        <div className={TILE}>
          <h3 className={HEADING}>{installed ? "Installed" : "Install Dayfold"}</h3>
          <p className={`mt-1 ${NOTE}`}>
            {installed
              ? "You are using the installed app."
              : "Get its own icon and window, and open it without internet."}
          </p>
          {!installed && (
            <button
              type="button"
              aria-expanded={way === "prompt" ? undefined : showSteps}
              onClick={start}
              className="dl-btn dl-btn-primary mt-3"
              style={{ background: "#3451e8" }} // the dark theme's lighter blue is too faint under white
            >
              <Download className="h-4 w-4" />
              Install as an app
            </button>
          )}
          {steps && (
            <>
              <ol className="mt-3 space-y-2">
                {(way === "ios" ? IOS_STEPS : MENU_STEPS).map((step, i) => (
                  <li key={i} className={`flex items-start gap-2.5 ${NOTE}`}>
                    <span
                      aria-hidden="true"
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--dl-primary-soft)] text-[11px] font-bold text-[var(--dl-primary-2)]"
                    >
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              <p className={`mt-2 ${NOTE}`}>
                {way === "ios"
                  ? "On iPhone and iPad the app starts empty and keeps its own copy. Sign in there to bring your plans; PDF books must be added again."
                  : "Already installed? Open Dayfold from its icon."}
              </p>
            </>
          )}
          {installProblem && <Problem text={installProblem} />}
        </div>
        <div className={TILE}>
          <h3 className={HEADING}>Downloaded app files</h3>
          <p className={`mt-1 ${NOTE}`}>
            Clear these if Dayfold looks out of date. Your plans, books and sign-in are kept.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button
              type="button"
              aria-disabled={cache === "busy" || undefined}
              aria-busy={cache === "busy" || undefined}
              onClick={() => void clear()}
              className={`dl-btn dl-btn-ghost ${cache === "busy" ? "opacity-60" : ""}`}
            >
              <Trash2 className="h-4 w-4" />
              {cache === "busy" ? "Clearing…" : "Clear cache"}
            </button>
            <span role="status" className="text-[13px] font-semibold text-[var(--dl-ink)]">
              {cache === "done" && (
                <span className="flex items-center gap-1.5">
                  <Check aria-hidden="true" className="h-4 w-4 text-[var(--dl-mint)]" strokeWidth={2.6} />
                  Cache cleared
                </span>
              )}
            </span>
            {cache === "done" && (
              <button type="button" onClick={() => window.location.reload()} className="dl-btn dl-btn-ghost">
                Reload Dayfold
              </button>
            )}
          </div>
          {problem && <Problem text={problem} />}
        </div>
      </div>
    </section>
  );
}
