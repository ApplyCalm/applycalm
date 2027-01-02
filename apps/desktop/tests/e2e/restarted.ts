// The app that started itself again on a test's data folder: the test is not its parent, so it is
// known by what Chromium keeps in that folder, and ended by it.
import { existsSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { STEP_MS } from "./app.ts";
import { heldIn } from "./box-file.ts";
import { quitsWhenAsked } from "./quit-windows.ts";
import { until } from "./until.ts";

/** The port of DevTools the app on `userData` keeps in its folder, or "" while there is none. */
export const portOf = (userData: string): string =>
  heldIn(userData, "DevToolsActivePort")?.split("\n")[0] ?? "";

/** The process that has the app's lock on `userData`, as Chromium names it in the lock's link, if any. */
function lockedBy(userData: string): number | undefined {
  try {
    return Number(readlinkSync(join(userData, "SingletonLock")).split("-").at(-1));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** Ends the app on Windows, whose lock names no process and is gone with it, as its Quit does. */
async function quitOnWindows(userData: string): Promise<void> {
  const lock = join(userData, "lockfile");
  const port = portOf(userData);
  if (!existsSync(lock) || port === "") return;
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  if (!(await quitsWhenAsked(browser, userData, () => !existsSync(lock), STEP_MS)))
    throw new Error("The app that started again did not quit");
}

/** Ends the app that started itself again, by what it keeps in the test's own folder. */
export async function endAgain(userData: string): Promise<void> {
  if (process.platform === "win32") return quitOnWindows(userData);
  const id = lockedBy(userData);
  if (id === undefined) return;
  process.kill(id, "SIGTERM");
  await until("end of the app", () => (lockedBy(userData) === undefined ? true : undefined));
}
