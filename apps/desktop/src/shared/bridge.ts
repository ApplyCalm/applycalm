// What the preload script gives the page, and the IPC channels behind it.
import type { Bounds, TabState } from "./browser.ts";
import type { LoadedSettings, Settings, SettingsChange } from "./settings.ts";

export const CHANNELS = {
  getSettings: "settings:get",
  changeSettings: "settings:change",
  openPage: "browser:open",
  placeBrowser: "browser:place",
  goBack: "browser:back",
  goForward: "browser:forward",
  reload: "browser:reload",
  tabState: "browser:state",
  getTabState: "browser:get-state",
} satisfies Record<string, string>;

export interface ApplyCalmBridge {
  /** The settings in use, and where a settings file the app could not read was set aside. */
  readonly getSettings: () => Promise<LoadedSettings>;
  /** Saves one change and answers with the settings as saved. */
  readonly changeSettings: (change: SettingsChange) => Promise<Settings>;
  /** Opens what the person typed in the tab, or answers false when it is not an address. */
  readonly openPage: (typed: string) => Promise<boolean>;
  /** Shows the tab at the browser pane's bounds, or hides it at null. */
  readonly placeBrowser: (bounds: Bounds | null) => Promise<void>;
  readonly goBack: () => Promise<void>;
  readonly goForward: () => Promise<void>;
  readonly reload: () => Promise<void>;
  /** Calls `listener` with each change of the tab, and returns the way to stop. */
  readonly onTabState: (listener: (state: TabState) => void) => () => void;
  /** The tab's state now, or undefined before its first page. */
  readonly getTabState: () => Promise<TabState | undefined>;
}
