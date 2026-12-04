// What the main process does with an error nothing caught (ARCHITECTURE §9): it writes it to the
// log file, tells the page, which shows a notice, and goes on.
import { BrowserWindow, shell, type WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import type { ErrorKind, ErrorLog } from "./error-log.ts";
import { handle } from "./ipc.ts";

function record(log: ErrorLog, error: unknown, kind: ErrorKind): void {
  // A developer's terminal shows it too, as it does when nothing handles it.
  console.error(error);
  log.write(error, kind, new Date());
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed())
      window.webContents.send(CHANNELS.errorsChanged);
  }
}

/** From now on, an error nothing catches is written to `log` and shown, and the app goes on. */
export function catchUncaught(log: ErrorLog): void {
  process.on("uncaughtException", (error) => record(log, error, "uncaughtException"));
  process.on("unhandledRejection", (reason) => record(log, reason, "unhandledRejection"));
}

/** The page's calls behind the notice. */
export function serveErrors(window: BrowserWindow, log: ErrorLog): void {
  handle(window, CHANNELS.getErrors, Schema.Undefined, () => log.seen() ?? null);
  handle(window, CHANNELS.dismissErrors, Schema.Undefined, () => log.dismiss());
  handle(window, CHANNELS.showErrorLog, Schema.Undefined, () => shell.showItemInFolder(log.file));
}

/**
 * A test build's cue: each move of the app's page to another of its pages fails in the main
 * process, by turns with a throw in Electron's listener and with a rejection nothing awaits.
 */
export function failOnMoves(page: WebContents): void {
  let moves = 0;
  page.on("did-navigate-in-page", () => {
    moves += 1;
    if (moves % 2 === 0) void Promise.reject(new Error(`A made-up rejection on move ${moves}`));
    else throw new Error(`A made-up error on move ${moves}`);
  });
}
