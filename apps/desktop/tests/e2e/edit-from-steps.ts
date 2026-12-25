// What the end-to-end tests of "Edit from here" share: the message's pencil, its dialog and the feed.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { shown, shownWhen, STEP_MS } from "./app.ts";
import { send } from "./job-steps.ts";
import type { Say } from "./messages.ts";

export const box = (page: Page) => page.locator("#composer");
export const feed = (page: Page) => page.locator("[data-part=feed]");
/** The feed's entry of the message `text`. */
export const entry = (page: Page, text: string) =>
  feed(page)
    .locator("li")
    .filter({ has: page.locator('[data-from="person"]').getByText(text, { exact: true }) });
export const pencil = (page: Page, say: Say, text: string) =>
  entry(page, text).getByRole("button", { name: say("feed.editFrom") });
const dialog = (page: Page, say: Say) =>
  page.getByRole("alertdialog", { name: say("feed.editFromTitle") });
export const line = (page: Page, say: Say) => feed(page).getByText(say("feed.editedFrom"));
export const gone = { state: "detached", timeout: STEP_MS } as const;

/** Waits until the message `text` can be edited from. */
export const isOn = (page: Page, say: Say, text: string) =>
  shownWhen(
    page,
    ({ words, name }) =>
      [...document.querySelectorAll("[data-part=feed] li")].some(
        (item) =>
          item.querySelector("[data-from=person]")?.textContent?.includes(String(words)) &&
          item.querySelector(`button[aria-label="${name}"][aria-disabled=false]`) !== null,
      ),
    { words: text, name: say("feed.editFrom") },
    { timeout: STEP_MS },
  );

/** Sends `text`, and waits for the agent's reply and the end of its turn. */
export async function reply(page: Page, say: Say, text: string, answer: string): Promise<void> {
  await send(page, say, text);
  await shown(feed(page).getByText(answer, { exact: true }), { timeout: STEP_MS });
  await isOn(page, say, text);
}

/** Opens the question on the message `text`, by the pointer. */
export async function ask(page: Page, say: Say, text: string) {
  await entry(page, text).locator('[data-from="person"]').hover();
  await pencil(page, say, text).click();
  await shown(dialog(page, say), { timeout: STEP_MS });
  return dialog(page, say);
}

/** The pencil and Copy of the message `text` both stay in view, though the pointer has left it. */
export async function buttonsShow(page: Page, say: Say, text: string): Promise<void> {
  await page.mouse.move(0, 0);
  await shownWhen(
    page,
    ({ words, name }) => {
      const item = [...document.querySelectorAll("[data-part=feed] li")].find((one) =>
        one.querySelector("[data-from=person]")?.textContent?.includes(String(words)),
      );
      const buttons = [`button[aria-label="${name}"]`, "[data-copy-message]"];
      return buttons.every((button) => {
        const holder = item?.querySelector(button)?.parentElement;
        return holder && getComputedStyle(holder).opacity === "1";
      });
    },
    { words: text, name: say("feed.editFrom") },
    { timeout: STEP_MS },
  );
}

/** The pencil is off for the reason `key`, which the keyboard and a screen reader both reach. */
export async function offReason(page: Page, say: Say, text: string, key: string): Promise<void> {
  const button = pencil(page, say, text);
  const read = await button.evaluate((own) => ({
    off: own.getAttribute("aria-disabled"),
    tip: own.getAttribute("title"),
    why: document.getElementById(own.getAttribute("aria-describedby") ?? "")?.textContent,
  }));
  assert.deepEqual(read, { off: "true", tip: say(key), why: say(key) });
  await button.focus();
  assert.ok(await button.evaluate((own) => own === document.activeElement));
  await page.keyboard.press("Enter");
  assert.equal(await dialog(page, say).count(), 0);
}

/** The entries of the feed that are set aside, by their words. */
export const asides = (page: Page) =>
  feed(page)
    .locator("li[data-aside]")
    .evaluateAll((items) => items.map((item) => item.textContent));

/** Waits until the line that says what was set aside stands in view, whole and uncovered. */
export const inView = (page: Page, say: Say) =>
  shownWhen(
    page,
    ({ words }) => {
      const lines = [...document.querySelectorAll("[data-part=feed] li")];
      const own = lines.find((item) => item.textContent?.includes(String(words)));
      if (own === undefined) return false;
      const { left, width, top, bottom } = own.getBoundingClientRect();
      return [top + 2, bottom - 2].every((y) => {
        const at = document.elementFromPoint(left + width / 2, y);
        return at !== null && own.contains(at);
      });
    },
    { words: say("feed.editedFrom") },
    { timeout: STEP_MS },
  );
