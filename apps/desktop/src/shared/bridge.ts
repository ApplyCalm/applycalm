// What the preload script gives the page, and the IPC channels behind it.
import type { LoadedSettings, Settings, SettingsChange } from "./settings.ts";

export const CHANNELS = {
  getSettings: "settings:get",
  changeSettings: "settings:change",
} satisfies Record<string, string>;

export interface ApplyCalmBridge {
  /** The settings in use, and where a settings file the app could not read was set aside. */
  readonly getSettings: () => Promise<LoadedSettings>;
  /** Saves one change and answers with the settings as saved. */
  readonly changeSettings: (change: SettingsChange) => Promise<Settings>;
}
