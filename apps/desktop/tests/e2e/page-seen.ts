import type { Page } from "playwright-core";

/** Shows the page as hidden or in sight, as Chromium says it of a window the person put away. */
export const seesPage = (page: Page, seen: "hidden" | "visible") =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
    document.dispatchEvent(new Event("visibilitychange"));
  }, seen);
