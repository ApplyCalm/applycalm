// What the end-to-end tests of drafts share: the message box, and the person's ways to leave an
// application and come back to it.
import type { Page } from "playwright-core";
import { shown, shownWhen, STEP_MS } from "./app.ts";
import type { Say } from "./messages.ts";

export const boxOf = (page: Page, say: Say) =>
  page.getByRole("textbox", { name: say("composer.label") });

/** Waits until the box on screen reads `text`, as the screen just opened draws it. */
export const boxReads = (page: Page, text: string) =>
  shownWhen(
    page,
    ({ words }) => {
      const field = document.getElementById("composer");
      return field instanceof HTMLTextAreaElement && field.value === words;
    },
    { words: text },
    { timeout: STEP_MS },
  );

/**
 * Opens application `id` by its row in the sidebar, as the person does. One that waits its turn has
 * a second row in the waiting line, under this one.
 */
export const openRow = (page: Page, id: string) =>
  page
    .locator(`[data-part=sidebar] nav[aria-labelledby] a[href$="workspace/${id}"]`)
    .first()
    .click();

/** Opens New application from the sidebar, which holds no application. */
export const openNew = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("start.newApplication"), exact: true }).click();

/** The keys that put the draft in the message box aside, or open the list with an empty box. */
export const PUT = "ControlOrMeta+s";
/** The open list of the drafts put aside, and the words of each. */
export const menu = (page: Page) => page.locator("[data-part=stash-menu]");
export const rows = (page: Page) => menu(page).locator("[data-part=take-back] bdi");
/** The number on the list's button, which none has while nothing is put aside. */
export const counted = (page: Page, total: string) =>
  shown(page.locator("[data-part=stash-count]").getByText(total, { exact: true }), {
    timeout: STEP_MS,
  });
