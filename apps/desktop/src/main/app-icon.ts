// The icon in the menu bar, or in the taskbar or panel of Windows and Linux, that stands for the
// app while its window is closed (stay-open.ts).
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { Menu, Tray } from "electron";
import type { AppIcon } from "./stay-open.ts";

/** What the icon offers, the way back to the window first. */
export interface IconWords {
  readonly name: string;
  readonly open: string;
  readonly quit: string;
}

export interface IconPresses {
  readonly open: () => void;
  readonly quit: () => void;
}

export type ShowIcon = (words: IconWords, presses: IconPresses) => AppIcon;

/** The build puts the pictures in this folder beside main.js. macOS colours a template itself. */
const pictureIn = (folder: string): string => {
  if (process.platform === "darwin") return join(folder, "trayTemplate.png");
  return join(folder, process.platform === "win32" ? "tray.ico" : "tray.png");
};

/** Shows the system's own icon, with its picture from `folder`. */
export const systemIcon =
  (folder: string): ShowIcon =>
  (words, presses) => {
    const icon = new Tray(pictureIn(folder));
    icon.setToolTip(words.name);
    icon.setContextMenu(
      Menu.buildFromTemplate([
        { label: words.open, click: presses.open },
        { type: "separator" },
        { label: words.quit, click: presses.quit },
      ]),
    );
    // On macOS a click opens the menu, and on the others it is how a person expects the window.
    if (process.platform !== "darwin") icon.on("click", presses.open);
    return { remove: () => icon.destroy() };
  };

const ANSWER_MS = 2000;
const WATCHER = "org.kde.StatusNotifierWatcher";

/**
 * Whether this desktop shows such icons. macOS and Windows always do. A Linux desktop says so on
 * its session bus, and some, such as GNOME without an extension, have no place for one.
 */
export async function iconShows(): Promise<boolean> {
  if (process.platform !== "linux") return true;
  const ask = ["call", "--session", "--dest", WATCHER, "--object-path", "/StatusNotifierWatcher"];
  const get = ["--method", "org.freedesktop.DBus.Properties.Get", WATCHER];
  try {
    const args = [...ask, ...get, "IsStatusNotifierHostRegistered"];
    const { stdout } = await promisify(execFile)("gdbus", args, { timeout: ANSWER_MS });
    return stdout.includes("true");
  } catch {
    // Nobody answers, or there is no way to ask. Closing then quits, which strands nobody.
    return false;
  }
}
