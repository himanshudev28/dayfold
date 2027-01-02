"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { soundsOn } from "@/lib/sounds";

interface BurstInstance {
  id: number;
  x: number;
  y: number;
  word: string;
  particles: {
    tx: number;
    ty: number;
    rot: number;
    color: string;
    delay: number;
    isStar: boolean;
    size: number;
  }[];
}

const BURST_COLORS = [
  "#3451e8",
  "#7c5cff",
  "#e5486a",
  "#0e9f6e",
  "#ffc53d",
  "#1d8fe1",
  "#e0559b",
];

let audioCtx: AudioContext | null = null;
export function playChime(pitch = 660) {
  try {
    // The "Sounds" switch in Settings
    if (typeof window === "undefined" || !soundsOn()) return;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.25, now + 0.09);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } catch {
    // ignore autoplay restriction
  }
}

type BurstListener = (b: BurstInstance) => void;
const listeners = new Set<BurstListener>();
let nextBurstId = 1;

/**
 * Triggers a confetti + floating word pill burst at screen coords
 * (or directly from a click event's target element / pointer position).
 */
export function triggerBurst(
  source: React.MouseEvent | { clientX: number; clientY: number } | HTMLElement | null | undefined,
  /** Empty for sparks alone. */
  word = "Nice!",
  pitch = 660,
  count = 16
) {
  let x = typeof window !== "undefined" ? window.innerWidth / 2 : 500;
  let y = typeof window !== "undefined" ? window.innerHeight / 2 : 300;
  if (source) {
    if ("getBoundingClientRect" in source) {
      const r = source.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    } else if ("currentTarget" in source && source.currentTarget instanceof HTMLElement) {
      const r = source.currentTarget.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    } else if ("clientX" in source) {
      x = source.clientX;
      y = source.clientY;
    }
  }

  const particles = Array.from({ length: count }).map((_, i) => {
    const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    const dist = 42 + Math.random() * 68;
    return {
      tx: Math.cos(angle) * dist,
      ty: Math.sin(angle) * dist - 18,
      rot: (Math.random() - 0.5) * 320,
      color: BURST_COLORS[i % BURST_COLORS.length],
      delay: Math.random() * 0.06,
      isStar: i % 4 === 0,
      size: 6 + Math.random() * 6,
    };
  });

  const instance: BurstInstance = { id: nextBurstId++, x, y, word, particles };
  listeners.forEach((fn) => fn(instance));
  playChime(pitch);
}

export function ConfettiLayer() {
  const [bursts, setBursts] = useState<BurstInstance[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const onBurst: BurstListener = (b) => {
      setBursts((prev) => [...prev, b]);
      setTimeout(() => {
        setBursts((prev) => prev.filter((item) => item.id !== b.id));
      }, 1150);
    };
    listeners.add(onBurst);
    return () => {
      listeners.delete(onBurst);
    };
  }, []);

  if (!mounted || bursts.length === 0) return null;

  return createPortal(
    <>
      {bursts.map((b) => (
        <div
          key={b.id}
          className="dl-burst"
          style={{ left: b.x, top: b.y }}
          aria-hidden="true"
        >
          {b.particles.map((p, i) =>
            p.isStar ? (
              <span
                key={i}
                className="dl-spark"
                style={
                  {
                    "--s": `${p.size + 4}px`,
                    "--c": p.color,
                    "--tx": `${p.tx}px`,
                    "--ty": `${p.ty}px`,
                    "--rot": `${p.rot}deg`,
                    animationDelay: `${p.delay}s`,
                  } as React.CSSProperties
                }
              />
            ) : (
              <i
                key={i}
                style={
                  {
                    background: p.color,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    "--tx": `${p.tx}px`,
                    "--ty": `${p.ty}px`,
                    "--rot": `${p.rot}deg`,
                    animationDelay: `${p.delay}s`,
                  } as React.CSSProperties
                }
              />
            )
          )}
          {b.word && <b>{b.word}</b>}
        </div>
      ))}
    </>,
    document.body
  );
}
