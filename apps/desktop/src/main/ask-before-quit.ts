// Asks before a quit that loses work: forms someone began in the browser, or a CV import, which the
// main process keeps in memory alone (ARCHITECTURE §8 and §7, step 1).
import { type BrowserWindow, dialog, type MessageBoxOptions, powerMonitor } from "electron";
import type { i18n } from "i18next";
import type { Settings } from "../shared/settings.ts";
import type { KeptImport } from "./cv-import-kept.ts";
import type { QuitAsk } from "./quit-ask.ts";
import { quitBox } from "./quit-box.ts";
import { holdsShutdown } from "./shutdown.ts";

interface Asked extends Pick<KeptImport, "loses" | "settled"> {
  readonly quit: QuitAsk;
  /** How many open pages hold a form someone began. */
  readonly formsBegun: () => number;
  /** Opens the window again. */
  readonly toFront: () => void;
  readonly settings: () => Settings;
  /** Hears that the box could not open. The app stays open then. */
  readonly failed: (error: unknown) => void;
}

/** Asks whether to quit all the same. */
async function agreed(
  window: BrowserWindow,
  box: MessageBoxOptions,
  toFront: () => void,
): Promise<boolean> {
  const gone = window.isDestroyed();
  // A box on a window that is hidden, or about to be, hides with it. One on no window stops the
  // whole app on macOS until it is answered, a shutdown too.
  if (!gone) toFront();
  const { response } = await (gone
    ? dialog.showMessageBox(box)
    : dialog.showMessageBox(window, box));
  return response === 1;
}

/** From now on a quit, or a close of `window` that quits, asks while it would lose work. */
export function askBeforeQuit(window: BrowserWindow, text: i18n, asked: Asked): void {
  const { quit, loses, settled, settings, failed, toFront } = asked;
  // The forms go with a window that is gone, and no answer brings them back.
  const forms = () => (window.isDestroyed() ? 0 : asked.formsBegun());
  quit.about({
    needed: () => forms() > 0 || loses() !== undefined,
    settled,
    failed,
    agreed: () =>
      agreed(window, quitBox(text, settings(), { forms: forms(), loses: loses() }), toFront),
  });
  window.on("close", quit.closing);
  // A shutdown waits for no box, nor does a sign-out on Windows, which tells its windows, or macOS.
  // A Linux desktop that closes each window as the person signs out looks like their own close.
  window.on("session-end", quit.signalled);
  powerMonitor.on("shutdown", (...told: readonly unknown[]) => {
    quit.signalled();
    holdsShutdown(told[0], process.platform);
  });
}
