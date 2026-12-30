// Closing the window: with Phone access on the app goes on without it (stay-open.ts).
import { join } from "node:path";
import { app, type BrowserWindow, dialog } from "electron";
import type { i18n } from "i18next";
import { iconShows, type ShowIcon, systemIcon } from "./app-icon.ts";
import { type ServedPhones, servePhones } from "./phones-ipc.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import type { Telling } from "./telling.ts";
import { stayOpen, type StayOpen, untilAgreed } from "./stay-open.ts";

interface CloseOptions {
  readonly text: i18n;
  readonly settings: Pick<SettingsKeeper, "current" | "edit">;
  /** Whether Phone access is on now. */
  readonly needed: () => boolean;
  /** Whether a quit waits for the person's answer, so the app may yet go on. */
  readonly quitAsks: () => boolean;
  readonly toFront: () => void;
  readonly failed: (error: unknown) => void;
  /** The folder of the built app's files. */
  readonly files: string;
  /** A hidden test run's stand-in for the system's icon (test-run.ts). */
  readonly icon?: ShowIcon | undefined;
}

export type AwayOptions = Omit<Parameters<typeof servePhones>[1], "turned" | "waits"> &
  Omit<CloseOptions, "needed"> & { readonly tell: Pick<Telling, "phonesTurned" | "waits"> };

export interface PhonesAway extends ServedPhones {
  /** Hears that the window is opened again. */
  readonly opened: () => void;
}

const quit = () => app.quit();

/** Where this system shows the icon, in the person's words. */
function whereItIs({ t }: i18n): string {
  if (process.platform === "darwin") return t("closing.detailMac");
  return process.platform === "win32" ? t("closing.detailWindows") : t("closing.detailLinux");
}

/** Says that the app goes on, and gives false when the person would rather quit. */
async function ask(window: BrowserWindow, text: i18n): Promise<boolean> {
  const { response } = await dialog.showMessageBox(window, {
    type: "info",
    message: text.t("closing.title", { product: text.t("product") }),
    detail: whereItIs(text),
    buttons: [text.t("closing.close"), text.t("menu.quit", { product: text.t("product") })],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return response === 0;
}

/**
 * macOS leaves an empty screen behind when a window in full screen is hidden, so it leaves that
 * first. Gives how to call the hiding off until then.
 */
export function hide(window: BrowserWindow): () => void {
  const away = () => window.hide();
  if (window.isFullScreen()) {
    window.once("leave-full-screen", away);
    window.setFullScreen(false);
  } else away();
  return () => window.off("leave-full-screen", away);
}

/** From now on closing `window` hides it while the phones can need the app. */
function staysAfterClose(window: BrowserWindow, options: CloseOptions): StayOpen {
  const { text, settings, toFront } = options;
  const showIcon = options.icon ?? systemIcon(join(options.files, "tray"));
  const stays = stayOpen({
    needed: options.needed,
    iconShows,
    agreed: untilAgreed(
      () => settings.current().toldItStays === true,
      () => ask(window, text),
      () => settings.edit((current) => ({ ...current, toldItStays: true })).catch(options.failed),
    ),
    showIcon: () => {
      const product = text.t("product");
      const open = text.t("closing.open", { product });
      const words = { name: product, open, quit: text.t("menu.quit", { product }) };
      return showIcon(words, { open: toFront, quit });
    },
    hide: () => hide(window),
    quit,
    failed: options.failed,
  });
  window.on("close", stays.closing);
  app.on("before-quit", () => {
    if (!options.quitAsks()) stays.quitting();
  });
  // Windows closes the windows itself as the person signs out or shuts down.
  window.on("session-end", stays.quitting);
  // A click on the Dock's icon, which stays there.
  app.on("activate", () => {
    if (stays.closed()) toFront();
  });
  return stays;
}

/** Phone access, with the window that can close while it is on. */
export function servePhonesAway(window: BrowserWindow, options: AwayOptions): PhonesAway {
  const { tell } = options;
  let phones: ServedPhones | undefined;
  const stays = staysAfterClose(window, { ...options, needed: () => phones?.on() ?? false });
  const turned = () => {
    tell.phonesTurned();
    stays.turned();
  };
  phones = servePhones(window, { ...options, turned, waits: tell.waits });
  return { ...phones, opened: stays.opened };
}
