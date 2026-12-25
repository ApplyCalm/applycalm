// What the end-to-end tests of the side chat share: its parts on the page, the scripted turns, and
// what stands of the application beside it.
import type { Page } from "playwright-core";
import { shown, shownWhen, STEP_MS } from "./app.ts";
import { FIT_TURN, IMPORT_TURN } from "./fit-steps.ts";
import { firstTurnCalls, shownId } from "./job-steps.ts";
import type { Say } from "./messages.ts";

export const box = (page: Page) => page.locator("#composer");
export const sideField = (page: Page) => page.locator("#side-composer");
export const side = (page: Page) => page.locator("[data-part=side-chat]");
export const sideButton = (page: Page) => page.locator("[data-part=side-button]");
export const gone = { state: "detached", timeout: STEP_MS } as const;

/** The question of the side chat that holds `text`, with its answer. */
export const asked = (page: Page, text: string) =>
  page.locator("[data-part=side-question]").filter({ hasText: text });

/** Waits until the element `id` has the keys. */
export const hasKeys = (page: Page, id: string) =>
  shownWhen(page, ({ of }) => document.activeElement?.id === of, { of: id }, { timeout: STEP_MS });

export const sideNamed = (page: Page, say: Say, key: string) =>
  side(page).getByRole("button", { name: say(key), exact: true });

/**
 * The import, the turn that asks about `form`, and the turn that proposes a CV once the file
 * `proposes` exists. Until then the application's agent is at work.
 */
export const turnsBeside = (form: string, proposes: string) => [
  IMPORT_TURN,
  { calls: firstTurnCalls(form) },
  { calls: FIT_TURN.calls.map((call) => ({ ...call, when: proposes })) },
];

/** What a side chat must leave as it is. */
export const standing = (page: Page) =>
  page.evaluate(async (id) => {
    const { runs, messages, helpers, working } = await window.applycalm.getJob(id);
    return { runs: runs.length, messages, helpers, working };
  }, shownId(page));

/** Waits until a screen reader was told `words` by the side chat's own region. */
export const sideSaid = (page: Page, words: string) =>
  shownWhen(
    page,
    ({ text }) =>
      document.querySelector("[data-part=side-said]")?.textContent?.includes(String(text)) === true,
    { text: words },
    { timeout: STEP_MS },
  );

/** Waits until the application's own Stop is on the page, as while its agent works. */
export const works = (page: Page, say: Say) =>
  shown(page.getByRole("button", { name: say("composer.stop"), exact: true }), {
    timeout: STEP_MS,
  });

/** Opens application `id` in an app that just started. */
export const openAt = (page: Page, id: string) =>
  page.evaluate((key) => {
    location.hash = `#workspace/${key}`;
  }, id);
