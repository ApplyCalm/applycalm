// Where this copy of the app runs from, which says who can install a newer version of it
// (ARCHITECTURE §9).
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { AppUpdate } from "../shared/app-update.ts";

type Variables = Readonly<Record<string, string | undefined>>;

interface Place {
  readonly platform: NodeJS.Platform;
  readonly env: Variables;
  readonly execPath: string;
}

/**
 * Whether the program at `execPath` runs out of the AppImage the variables name. An AppImage hands
 * them on to all it starts, so a terminal can give another one's to a copy from the .deb.
 */
export const inAppImage = ({ APPIMAGE, APPDIR }: Variables, execPath: string): boolean =>
  Boolean(APPIMAGE) && Boolean(APPDIR) && execPath.startsWith(`${APPDIR ?? ""}/`);

export function whoInstalls(
  built: AppUpdate["installs"],
  { platform, env, execPath }: Place,
): AppUpdate["installs"] {
  if (built !== "app" || platform !== "linux") return built;
  return inAppImage(env, execPath) ? "app" : "person";
}

/**
 * The updater of electron-updater for this copy. The one for an AppImage looks for nothing outside
 * of one. The library's own pick for a .deb installs with the administrator's password, so there
 * the app only looks, and the person installs.
 */
export function updaterOf({ platform, env, execPath }: Place) {
  if (platform === "darwin") return "MacUpdater";
  if (platform !== "linux") return "NsisUpdater";
  return inAppImage(env, execPath) ? "AppImageUpdater" : "DebUpdater";
}

/** Whether the Windows installer put the program at `execPath` there, with its uninstaller beside it. */
export const isInstalled = (execPath: string): boolean =>
  existsSync(join(dirname(execPath), `Uninstall ${basename(execPath)}`));
