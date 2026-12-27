// What the end-to-end tests of drafts share: the message box, and the person's ways to leave an
// application and come back to it.
import type { Page } from "playwright-core";
import { shownWhen, STEP_MS } from "./app.ts";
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
