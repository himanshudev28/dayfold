import { BookOpen, Droplets, Footprints, Moon, Plus, Wind, type LucideIcon } from "lucide-react";
import type { HabitIcon } from "@/lib/today/habits";

export const HABIT_GLYPHS: Record<HabitIcon, LucideIcon> = {
  water: Droplets,
  read: BookOpen,
  move: Footprints,
  breathe: Wind,
  sleep: Moon,
  journal: Plus,
};
