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
