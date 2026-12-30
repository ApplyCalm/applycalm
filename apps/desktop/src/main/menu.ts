// The application menu, in the language the person chose (ARCHITECTURE §12.2, native parts).
// Every item names a label, and a role where one does all of its work: a role without a label shows Electron's English name.
// It has no Reload and no developer tools, which Electron's default menu gives a person's build.
import type { KeyboardInputEvent, MenuItemConstructorOptions } from "electron";
import type { i18n } from "i18next";
import { isAppAddress } from "./app-address.ts";

type Translate = i18n["t"];

/** What the items without a role do. */
export interface MenuPresses {
  readonly inline: () => void;
  /** Looks for a newer version. A build that brings none has no such item. */
  readonly update: (() => void) | undefined;
}

const updateItem = (t: Translate, update: MenuPresses["update"]): MenuItemConstructorOptions[] =>
  update === undefined ? [] : [{ label: t("menu.checkForUpdates"), click: update }];

function appMenu(t: Translate, update: MenuPresses["update"]): MenuItemConstructorOptions {
  const product = t("product");
  return {
    label: product,
    submenu: [
      { role: "about", label: t("menu.about", { product }) },
      ...updateItem(t, update),
      { type: "separator" },
      { role: "services", label: t("menu.services") },
      { type: "separator" },
      { role: "hide", label: t("menu.hide", { product }) },
      { role: "hideOthers", label: t("menu.hideOthers") },
      { role: "unhide", label: t("menu.showAll") },
      { type: "separator" },
      { role: "quit", label: t("menu.quit", { product }) },
    ],
  };
}

function fileMenu(t: Translate, update: MenuPresses["update"]): MenuItemConstructorOptions {
  return {
    label: t("menu.file"),
    submenu: [
      ...updateItem(t, update),
      { role: "quit", label: t("menu.quit", { product: t("product") }) },
    ],
  };
}

/** What the item needs of a page. */
interface Pastes {
  readonly getURL: () => string;
  readonly sendInputEvent: (key: KeyboardInputEvent) => void;
  readonly pasteAndMatchStyle: () => void;
}

/**
 * Pastes as plain text into the page that has the focus. A press of the item itself gives the app's
 * page no key, which it reads to keep a long paste in the message, so the page gets the key first.
 */
export function pasteInline(page: Pastes | null): void {
  if (page === null) return;
  if (isAppAddress(page.getURL()))
    page.sendInputEvent({ type: "keyDown", keyCode: "V", modifiers: ["cmd", "shift"] });
  page.pasteAndMatchStyle();
}

function editMenu(t: Translate, mac: boolean, inline: () => void): MenuItemConstructorOptions {
  const matchStyle: MenuItemConstructorOptions[] = mac
    ? [
        {
          click: inline,
          label: t("menu.edit.pasteAndMatchStyle"),
          // T3 Code's key, which Chromium takes by itself on the other systems.
          accelerator: "Shift+Cmd+V",
        },
      ]
    : [];
  return {
    label: t("menu.edit.title"),
    submenu: [
      { role: "undo", label: t("menu.edit.undo") },
      { role: "redo", label: t("menu.edit.redo") },
      { type: "separator" },
      { role: "cut", label: t("menu.edit.cut") },
      { role: "copy", label: t("menu.edit.copy") },
      { role: "paste", label: t("menu.edit.paste") },
      ...matchStyle,
      { role: "delete", label: t("menu.edit.delete") },
      { type: "separator" },
      { role: "selectAll", label: t("menu.edit.selectAll") },
    ],
  };
}

function viewMenu(t: Translate): MenuItemConstructorOptions {
  return {
    label: t("menu.view.title"),
    submenu: [
      { role: "resetZoom", label: t("menu.view.actualSize") },
      { role: "zoomIn", label: t("menu.view.zoomIn") },
      { role: "zoomOut", label: t("menu.view.zoomOut") },
      { type: "separator" },
      { role: "togglefullscreen", label: t("menu.view.fullScreen") },
    ],
  };
}

function windowMenu(t: Translate, mac: boolean): MenuItemConstructorOptions {
  const macOnly: MenuItemConstructorOptions[] = mac
    ? [
        { role: "zoom", label: t("menu.window.zoom") },
        { type: "separator" },
        { role: "front", label: t("menu.window.front") },
      ]
    : [];
  return {
    // Electron's own Window submenu would add a Close item in English, so it gets this one.
    role: "windowMenu",
    label: t("menu.window.title"),
    submenu: [{ role: "minimize", label: t("menu.window.minimize") }, ...macOnly],
  };
}

export function menuTemplate(
  t: Translate,
  platform: NodeJS.Platform,
  { inline, update }: MenuPresses,
): MenuItemConstructorOptions[] {
  const mac = platform === "darwin";
  return [
    mac ? appMenu(t, update) : fileMenu(t, update),
    editMenu(t, mac, inline),
    viewMenu(t),
    windowMenu(t, mac),
  ];
}
