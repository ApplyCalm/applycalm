// Brings the page of the app's window back when its process crashes or stops answering, as T3 Code's
// DesktopWindow.ts does (ARCHITECTURE §9). The runs, the tabs and the workspace are the main
// process's, so they go on meanwhile. T3 Code goes on trying a page that crashes again and again.
// Here the app asks the person instead, who may have only a blank window to look at.
import { type BrowserWindow, dialog } from "electron";
import type { i18n } from "i18next";
import { quitAtOnce } from "./quit.ts";
import { recoveryTries } from "./recovery-tries.ts";

const RELOAD_AFTER_MS = 500;
// Electron says a page is stuck once it owed an answer to a key or a press for fifteen seconds. A
// page that only had much to do gets this long on top before its process ends.
const ANSWER_WITHIN_MS = 5_000;

/** Asks the person what to do about a page that keeps crashing. Gives whether to open it again. */
async function askToOpen(window: BrowserWindow, text: i18n): Promise<boolean> {
  const { response } = await dialog.showMessageBox(window, {
    type: "error",
    message: text.t("errors.windowKeepsTitle"),
    detail: text.t("errors.windowKeepsDetail"),
    buttons: [text.t("errors.windowOpen"), text.t("menu.quit", { product: text.t("product") })],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return response === 0;
}

/** Ends the process of `window`'s page when it stays stuck, which its crash then recovers from. */
function endWhenStuck(window: BrowserWindow, stuck: () => void): void {
  let waiting: NodeJS.Timeout | undefined;
  const answered = () => {
    clearTimeout(waiting);
    waiting = undefined;
  };
  window.on("unresponsive", () => {
    waiting ??= setTimeout(() => {
      waiting = undefined;
      if (window.isDestroyed()) return;
      stuck();
      window.webContents.forcefullyCrashRenderer();
    }, ANSWER_WITHIN_MS);
  });
  window.on("responsive", answered);
  window.webContents.on("render-process-gone", answered);
  window.on("closed", answered);
}

/**
 * From now on, `window`'s page comes back after its process ended, at the address it showed, and
 * `crashed` hears why it ended before it does.
 */
export function recoverWindow(
  window: BrowserWindow,
  text: i18n,
  crashed: (why: string) => void,
): void {
  const tries = recoveryTries(() => performance.now());
  let stuck = false;
  endWhenStuck(window, () => {
    stuck = true;
  });
  const reload = () => {
    if (!window.isDestroyed()) window.webContents.reload();
  };
  const ask = async () => {
    if (!(await askToOpen(window, text))) return quitAtOnce();
    tries.forget();
    reload();
  };
  window.webContents.on("render-process-gone", (_event, { reason, exitCode }) => {
    // A page's process that ends by itself is no crash.
    if (reason === "clean-exit" || window.isDestroyed()) return;
    const ended = `The process of the window's page ended: ${reason}, exit code ${String(exitCode)}`;
    crashed(stuck ? `${ended}, as the page did not answer` : ended);
    stuck = false;
    if (tries.take()) setTimeout(reload, RELOAD_AFTER_MS);
    else void ask();
  });
}
