// What the main process does with an error nothing caught (ARCHITECTURE §9): it writes it to the
// log file, tells the page, which shows a notice, and goes on.
import { BrowserWindow, shell, type WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { described, type ErrorKind, type ErrorLog } from "./error-log.ts";
import { handle } from "./ipc.ts";

export interface CaughtErrors {
  readonly actionFailed: (error: unknown) => void;
  readonly cleanupFailed: (error: unknown) => void;
  readonly takeFailed: (error: unknown) => void;
  readonly deletionFailed: (kind?: "openCodeCleanup" | "openCodeCleanupModels") => void;
  /** Says that a start went back from the restored workspace, which is now in the folder `kept`. */
  readonly restoreUndone: (kept: string) => void;
  /** Says that the window's page ended, for the reason `why`, and is on its way back. */
  readonly windowCrashed: (why: string) => void;
  /** Serves the page's calls behind the notice, and tells `window`'s page of each new error. */
  readonly serve: (window: BrowserWindow) => void;
}

/** From now on, an error nothing catches is written to `log` and shown, and the app goes on. */
export function catchUncaught(log: ErrorLog): CaughtErrors {
  let shown: BrowserWindow | undefined;
  // A send to a page whose frame is gone only warns (Electron's WebFrameMain::DeliverMessage), so
  // telling the page cannot throw inside the handler.
  const tell = () => {
    if (shown !== undefined && !shown.isDestroyed() && !shown.webContents.isDestroyed())
      shown.webContents.send(CHANNELS.errorsChanged);
  };
  const record = (error: unknown, kind: ErrorKind) => {
    const before = log.seen();
    log.write(error, kind, new Date());
    if (log.seen() === before) return;
    // A developer's terminal shows it too, as it does when nothing handles it.
    console.error(described(error));
    tell();
  };
  process.on("uncaughtException", (error) => record(error, "uncaughtException"));
  process.on("unhandledRejection", (reason) => record(reason, "unhandledRejection"));
  return {
    actionFailed: (error) => record(error, "jobAction"),
    cleanupFailed: (error) => record(error, "jobCleanup"),
    takeFailed: (error) => record(error, "takeControl"),
    deletionFailed: (kind = "openCodeCleanup") => {
      // Never log the provider's response, which can contain session text.
      log.write("session/delete", kind, new Date());
      tell();
    },
    restoreUndone: (kept) => {
      log.write(`The restored workspace is kept in ${kept}`, "restoreUndone", new Date());
      tell();
    },
    windowCrashed: (why) => {
      log.write(why, "windowBack", new Date());
      tell();
    },
    serve: (window) => {
      shown = window;
      handle(window, CHANNELS.getErrors, Schema.Undefined, () => log.seen() ?? null);
      handle(window, CHANNELS.dismissErrors, Schema.Undefined, () => {
        log.dismiss();
        tell();
      });
      handle(window, CHANNELS.showErrorLog, Schema.Undefined, () =>
        shell.showItemInFolder(log.file),
      );
    },
  };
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
