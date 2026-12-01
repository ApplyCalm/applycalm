// What the preload script gives the page, and the IPC channels behind it.
import type { Settings, SettingsChange } from "./settings.ts";

export const CHANNELS = {
  getSettings: "settings:get",
  changeSettings: "settings:change",
} satisfies Record<string, string>;

export interface ApplyCalmBridge {
  readonly getSettings: () => Promise<Settings>;
  /** Saves one change and answers with the settings as saved. */
  readonly changeSettings: (change: SettingsChange) => Promise<Settings>;
}
