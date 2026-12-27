// Asks before a quit that would lose a CV import, which the main process keeps in memory alone
// (ARCHITECTURE §7, step 1): one the AI still reads, or one the person has not saved.
import { type BrowserWindow, dialog, type MessageBoxOptions } from "electron";
import type { i18n } from "i18next";
import type { KeptImport } from "./cv-import-kept.ts";
import type { QuitAsk } from "./quit-ask.ts";

interface Asked extends Pick<KeptImport, "loses" | "settled"> {
  readonly quit: QuitAsk;
  /** Hears that the box could not open. The app stays open then. */
  readonly failed: (error: unknown) => void;
}

/** Asks whether to quit all the same. The Return and Escape keys keep the app open. */
async function agreed(window: BrowserWindow, { t }: i18n, reading: boolean): Promise<boolean> {
  const product = t("product");
  const box: MessageBoxOptions = {
    type: "warning",
    message: t("quitting.title"),
    detail: reading ? t("quitting.reading") : t("quitting.review"),
    buttons: [
      reading ? t("quitting.stay", { product }) : t("quitting.stayReview"),
      t("menu.quit", { product }),
    ],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
  // With Phone access on, the window can be hidden, and a box on it would hide with it.
  const { response } = await (window.isDestroyed() || !window.isVisible()
    ? dialog.showMessageBox(box)
    : dialog.showMessageBox(window, box));
  return response === 1;
}

/** From now on a quit, or a close of `window` that quits, asks while an import would be lost. */
export function askBeforeQuit(window: BrowserWindow, text: i18n, asked: Asked): void {
  const { quit, loses, settled, failed } = asked;
  quit.about({
    needed: () => loses() !== undefined,
    settled,
    failed,
    agreed: () => agreed(window, text, loses() === "reading"),
  });
  window.on("close", quit.closing);
  // Windows closes the windows itself as the person signs out or shuts down, and waits for no box.
  window.on("session-end", quit.signalled);
}
