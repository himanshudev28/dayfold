import type { SceneMode } from "@/lib/types";

export interface ScenePalette {
  sky: [string, string];
  /** From the far ridge to the near one. */
  hills: [string, string, string, string, string];
  /** The sun, or the moon, from its glow to its middle. */
  sunLayers: [string, string, string];
  cloud: string;
}

/** The colours of the four times of day, for the hero and the page banners. */
export const PALETTES: Record<SceneMode, ScenePalette> = {
  dawn: {
    sky: ["#ff9fc2", "#ffe0b8"],
    hills: ["#ffd09a", "#ff9db4", "#c88ae8", "#7d8df2", "#4b5cd6"],
    sunLayers: ["#fff4e0", "#ffd59e", "#ffa25c"],
    cloud: "#ffd2c6",
  },
  day: {
    sky: ["#6cc0ff", "#dff3ff"],
    hills: ["#ffd86b", "#8fe3a0", "#2fc4a4", "#2a97e0", "#3c4fd0"],
    sunLayers: ["#fff6c8", "#ffe07a", "#ffbf3a"],
    cloud: "#ffffff",
  },
  dusk: {
    sky: ["#5a48c8", "#ff9a72"],
    hills: ["#ffbf6e", "#ff7b8e", "#de5fae", "#8f4fc0", "#47348f"],
    sunLayers: ["#ffe7c2", "#ffb86e", "#f7764f"],
    cloud: "#ffd2c6",
  },
  night: {
    sky: ["#0b1336", "#2d3f8f"],
    hills: ["#4656b8", "#2f6aa8", "#563f9e", "#203f78", "#141d4c"],
    sunLayers: ["#eef2ff", "#dce4ff", "#c3d0ff"],
    cloud: "#8b98d8",
  },
};
