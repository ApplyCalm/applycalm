// What the preload script gives the page, and the IPC channels behind it.
import type { Settings } from "./settings.ts";

export const CHANNELS = {
  getSettings: "settings:get",
  setSettings: "settings:set",
} satisfies Record<string, string>;

export interface ApplyCalmBridge {
  readonly getSettings: () => Promise<Settings>;
  readonly setSettings: (settings: Settings) => Promise<Settings>;
}
