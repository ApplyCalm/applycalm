// The application menu on the system, apart from its template, which needs no Electron to test.
import { Menu, webContents } from "electron";
import type { i18n } from "i18next";
import { menuTemplate, pasteInline } from "./menu.ts";

const inline = (): void => pasteInline(webContents.getFocusedWebContents());

export function showMenu(text: i18n): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(text.t, process.platform, inline)));
}
