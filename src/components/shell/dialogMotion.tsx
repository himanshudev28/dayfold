import React from "react";
import { motion } from "framer-motion";

/** The dimmed page behind a dialog: fades with it, and closes it. */
export function Scrim({ label, onClose, className, tabIndex }: {
  label: string;
  onClose: () => void;
  className: string;
  tabIndex?: number;
}) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      tabIndex={tabIndex}
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.26 } }}
      transition={{ duration: 0.3 }}
      className={`absolute inset-0 ${className}`}
    />
  );
}

/** How a dialog's card arrives (a spring) and leaves (shorter, without one). */
export function cardMotion({ y = 18, scale = 0.97, duration = 0.5, leaveY = 10, leaveScale = 0.98, leave = 0.26 } = {}) {
  return {
    initial: { opacity: 0, y, scale },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: leaveY, scale: leaveScale, transition: { duration: leave, ease: [0.4, 0, 1, 1] as const } },
    transition: { type: "spring" as const, duration, bounce: 0.2 },
  };
}

/** For the box around scrim and card: while it leaves, clicks go to the page. */
export const LEAVING = { pointerEvents: "none" as const };
