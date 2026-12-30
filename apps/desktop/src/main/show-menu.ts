// The application menu on the system, apart from its template, which needs no Electron to test.
import { Menu, webContents } from "electron";
import type { i18n } from "i18next";
import { menuTemplate, pasteInline } from "./menu.ts";

const inline = (): void => pasteInline(webContents.getFocusedWebContents());
let update: (() => void) | undefined;

export function showMenu(text: i18n): void {
  const template = menuTemplate(text.t, process.platform, { inline, update });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** From now on the menu offers to look for a newer version, which calls `ask`. */
export function menuUpdates(text: i18n, ask: () => void): void {
  update = ask;
  showMenu(text);
}
