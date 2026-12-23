import { type BrowserWindow, nativeTheme } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import { CHANNELS } from "../shared/bridge.ts";
import { SettingsChangeSchema } from "../shared/settings.ts";
import type { ServedBrowser } from "./browser.ts";
import { handle } from "./ipc.ts";
import { followLanguage } from "./main-i18n.ts";
import type { settingsKeeper } from "./settings-store.ts";
import type { startSettings } from "./setup-due.ts";
import { showMenu } from "./show-menu.ts";
import type { Telling } from "./telling.ts";

/** Reads the settings and keeps a change, which the look, the menu and the tab follow at once. */
export function serveSettings(
  window: BrowserWindow,
  loaded: Awaited<ReturnType<typeof startSettings>>,
  settings: ReturnType<typeof settingsKeeper>,
  {
    text,
    browser,
    tell,
  }: { readonly text: i18n; readonly browser: ServedBrowser; readonly tell: Telling },
): void {
  handle(window, CHANNELS.getSettings, Schema.Undefined, () => ({
    ...loaded,
    settings: settings.current(),
  }));
  handle(window, CHANNELS.changeSettings, SettingsChangeSchema, async (change) => {
    const saved = await settings.change(change);
    nativeTheme.themeSource = saved.appearance;
    if (change.browserLook !== undefined) browser.lookAll(change.browserLook);
    await followLanguage(text, saved.language, {
      moved: () => showMenu(text),
      after: tell.settingsChanged,
    });
    return saved;
  });
}
