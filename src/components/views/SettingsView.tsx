"use client";

import React, { useState } from "react";
import { Bell, Check, CircleAlert, Download, Share, Smartphone, Trash2 } from "lucide-react";
import { CARD, CardHead, PageHead, ViewRoot } from "@/components/shared/Drawers";
import { NUDGE_LOOK } from "@/components/shell/Modals";
import { KINDS, setChannel, setKind, useNotifyPrefs } from "@/lib/notify";
import type { NudgeKind } from "@/lib/nudges";
import { usePhonePush } from "@/lib/push/client";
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
const COLUMN = "flex w-[62px] shrink-0 justify-center sm:w-[76px]";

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
      className={`flex h-11 w-12 items-center justify-center rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-[var(--dl-primary)] ${
        disabled ? "cursor-not-allowed opacity-55" : busy ? "cursor-progress opacity-60" : "cursor-pointer"
      }`}
    >
      <span
        className={`flex h-6 w-[42px] items-center rounded-full border-[1.5px] p-[2.5px] transition-colors duration-200 ${
          on
            ? "border-[var(--dl-primary)] bg-[var(--dl-primary)]"
            : "border-[var(--dl-ink-3)] bg-[var(--dl-surface-2)]"
        }`}
      >
        <span
          className={`h-4 w-4 rounded-full transition-transform duration-200 ${
            on ? "translate-x-[18px] bg-[#fff]" : "bg-[var(--dl-ink-3)]"
          }`}
        />
      </span>
    </button>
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
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div>
          <Notifications />
        </div>
        <div id={APP_SECTION} tabIndex={-1} className="scroll-mt-4 outline-none">
          <AppCard />
        </div>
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

      <div aria-hidden="true" className="flex justify-end text-[11.5px] font-semibold text-[var(--dl-ink-3)]">
        <span className={COLUMN}>Website</span>
        {showPhone && <span className={COLUMN}>{device}</span>}
      </div>
      <div className="flex min-h-[56px] items-center border-b border-[var(--dl-line-2)] pb-1">
        <p className={`min-w-0 flex-1 ${HEADING}`}>All notifications</p>
        <span className={COLUMN}>
          <Switch label="All website notifications" on={prefs.site.on} onChange={(on) => setChannel("site", on)} />
        </span>
        {showPhone && (
          <span className={COLUMN}>
            <Switch label={`All ${device.toLowerCase()} notifications`} on={phoneOn} busy={busy} onChange={(on) => void switchPhone(on)} />
          </span>
        )}
      </div>
      {showPhone && problem && <Problem text={problem} />}

      <ul className="divide-y divide-[var(--dl-line)]">
        {KINDS.map((kind) => {
          const { Icon, tone } = NUDGE_LOOK[kind];
          const { name, about } = KIND_TEXT[kind];
          return (
            <li key={kind} className="flex min-h-[60px] items-center py-1.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] text-white"
                style={{ background: tone }}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0 flex-1 pl-3">
                <p className={HEADING}>{name}</p>
                <p className="text-[12px] leading-snug text-[var(--dl-ink-3)]">{about}</p>
              </div>
              <span className={COLUMN}>
                <Switch
                  label={`${name}, website`}
                  on={!prefs.site.off.includes(kind)}
                  disabled={!prefs.site.on}
                  onChange={(on) => setKind("site", kind, on)}
                />
              </span>
              {showPhone && (
                <span className={COLUMN}>
                  <Switch
                    label={`${name}, ${device.toLowerCase()}`}
                    on={!prefs.phone.off.includes(kind)}
                    disabled={!phoneOn}
                    onChange={(on) => setKind("phone", kind, on)}
                  />
                </span>
              )}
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
      <div className="mb-5 border-b border-[var(--dl-line)] pb-5">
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
    </section>
  );
}
