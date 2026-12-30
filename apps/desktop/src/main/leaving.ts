// The two ways the app ends by the person's press that may lose work, so each asks first: a quit
// (ask-before-quit.ts) and a restart for an update (app-update-ipc.ts).
import type { BrowserWindow } from "electron";
import type { i18n } from "i18next";
import { serveAppUpdate, type UpdateServed } from "./app-update-ipc.ts";
import { askBeforeQuit } from "./ask-before-quit.ts";
import type { ServedBrowser } from "./browser.ts";
import type { QuitAsk } from "./quit-ask.ts";
import type { SettingsKeeper } from "./settings-store.ts";

export interface Leaving extends Omit<UpdateServed, "settings" | "toFront"> {
  readonly quit: QuitAsk;
  readonly browser: Pick<ServedBrowser, "formsBegun">;
  readonly settings: Pick<SettingsKeeper, "current">;
  readonly toFront: (window: BrowserWindow) => void;
}

export function serveLeaving(window: BrowserWindow, text: i18n, of: Leaving): void {
  const front = { settings: of.settings.current, toFront: () => of.toFront(window) };
  askBeforeQuit(window, text, { ...of, ...of.browser, ...front });
  serveAppUpdate(window, text, { ...of, ...front });
}
