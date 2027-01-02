// How the app's window comes up.
import type { BrowserWindow } from "electron";
import { keepUnseen } from "./test-run.ts";

/**
 * Brings a window up. A person's run comes to the front. A `hidden` test run never shows one, so it
 * never covers the owner's work or takes the focus, as the owner asked on 2026-12-01. Maximizing
 * shows a window too, so only a shown one maximizes.
 */
export const revealing =
  (hidden: boolean) =>
  (window: BrowserWindow, maximized = false): void => {
    if (hidden) return keepUnseen(window);
    if (maximized) window.maximize();
    window.show();
  };

/** What Electron tells of a failed load, last whether it was the page's own and not a frame's. */
type Failed = [event: unknown, code: number, words: string, address: string, ofPage: boolean];

interface Opens {
  readonly isDestroyed: () => boolean;
  readonly once: (event: "ready-to-show", then: () => void) => unknown;
  readonly webContents: {
    readonly once: (event: "did-finish-load", then: () => void) => unknown;
    readonly on: (event: "did-fail-load", then: (...told: Failed) => void) => unknown;
  };
}

/** Chromium's code for a load that was cancelled, as one that another load took the place of. */
const ABORTED = -3;

/**
 * Calls `show` once, when `window` is first ready to be seen. Chromium on Wayland may never say that
 * it is, so on Linux a page that has loaded counts too, as in T3 Code, and one that failed to, as the
 * app would else be there with no window.
 */
export function onceReady(
  window: Opens,
  show: () => void,
  platform: NodeJS.Platform = process.platform,
): void {
  let shown = false;
  const ready = () => {
    if (shown || window.isDestroyed()) return;
    shown = true;
    show();
  };
  window.once("ready-to-show", ready);
  if (platform !== "linux") return;
  window.webContents.once("did-finish-load", ready);
  window.webContents.on("did-fail-load", (...[, code, , , ofPage]) => {
    if (ofPage && code !== ABORTED) ready();
  });
}
