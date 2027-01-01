// What the tests of the screen reader's live region share: what it was given, the setting that
// gives it every step, and a picture of a part in both appearances.
import type { Locator, Page } from "playwright-core";
import { openSettings, shown, shownWhen, STEP_MS } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import type { Say } from "./messages.ts";

/** Keeps every text the live region is given, on the page's root, one to a line. */
export const listen = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    let last = "";
    new MutationObserver(() => {
      const said = document.querySelector("[data-part=announcer]")?.textContent ?? "";
      if (said !== last && said !== "")
        root.setAttribute("data-said", `${root.getAttribute("data-said") ?? ""}${said.trim()}\n`);
      last = said;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

/** Waits until the region was given a text that holds `words`. */
export const hears = (page: Page, words: string) =>
  shownWhen(
    page,
    ({ text }) =>
      document.documentElement.getAttribute("data-said")?.includes(String(text)) === true,
    { text: words },
    { timeout: STEP_MS },
  );

export const timesSaid = async (page: Page, words: string) =>
  ((await page.locator("html").getAttribute("data-said")) ?? "").split(words).length - 1;

export async function hearEachStep(page: Page, say: Say) {
  await openSettings(page, "general");
  const group = page.getByRole("radiogroup", { name: say("settings.announcements.label") });
  await group.getByRole("radio", { name: say("settings.announcements.everything") }).click();
  await shown(
    group.locator("[aria-checked=true]").getByText(say("settings.announcements.everything")),
  );
  await page.goto("applycalm://app/index.html#workspace/new");
}

/** Keeps `part` in both appearances, as `file` with `-light` or `-dark` after it. */
export async function picture(page: Page, part: Locator, file: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await shown(part);
    await attachmentShot(page, `${file}-${colorScheme}.png`);
  }
  await page.emulateMedia({ colorScheme: "light" });
}
