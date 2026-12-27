// What the tests of a filled form whose page closed with the app share: the forms, the ready card,
// the second start of the app and the pictures of each state (Next 888).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { fakeHarnessFile, freshFolder, type RunningApp, shown, startApp, STEP_MS } from "./app.ts";
import {
  browserBar,
  handoff,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

/** Each language in the look its pictures are read in. */
export const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
] as const;
export type Shown = (typeof LOOKS)[number];

const READY = handoff("ready_to_submit", "Read the form.");
export const toForm = {
  name: "ac_browser_navigate",
  arguments: { target: { kind: "confirmed-form" } },
};
/** Fills the field `name` of the form, which is open or `opens` first. */
export const filling = (name: string, text: string, opens = false) => ({
  calls: [...(opens ? [toForm] : []), read, type(name, text), READY],
});

export const cards = (page: Page, say: Say) =>
  page.locator("article").filter({ hasText: say("ready.filled") });

/** Takes the picture `name` of `test` as the app looks now, with the last card in view. */
export function picturesOf(folder: string) {
  mkdirSync(folder, { recursive: true });
  return async (page: Page, say: Say, name: string) => {
    await cards(page, say).last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(folder, `${name}.png`) });
  };
}

/** What the sidebar says of the application it lists. */
export const nextStep = (page: Page) =>
  page.locator("[data-part=sidebar] [data-next]").first().textContent();

/** Whether the button `name` of `within` is the main one. */
export const leads = (within: ReturnType<typeof cards>, name: string) =>
  within.getByRole("button", { name }).evaluate((button) => button.matches(".bg-action"));

/** The form's tab in the browser's strip, while it is the one on show. */
export const onShow = (page: Page, title: string) =>
  browserBar(page).locator("[aria-current=true]", { hasText: title });

/** The person types `address` in the browser's address bar. */
export async function goesTo(page: Page, say: Say, address: string) {
  const field = page.getByRole("textbox", { name: say("browser.address") });
  await field.fill(address);
  await field.press("Enter");
}

/** The person writes `text` in the field `label` of the page at `address`, as with their mouse. */
export async function writes(app: RunningApp, address: string, label: string, text: string) {
  const field = tabPage(app, address).getByLabel(label).first();
  await field.click();
  await field.fill(text);
  return field;
}

/** An app whose application was handed over as ready on `form`, after `then`, and closed since. */
export async function filledThenClosed(
  name: string,
  [language, appearance]: Shown,
  { form, fill }: { readonly form: string; readonly fill: object },
  then?: (app: RunningApp, say: Say) => Promise<void>,
) {
  const userData = freshFolder(`${name}-${language}`);
  writeFileSync(
    fakeHarnessFile(userData),
    JSON.stringify({ turns: turnsIn(language, form, [fill]) }),
  );
  const app = await startApp(userData, { language, appearance });
  const say = messagesOf(language);
  try {
    await toFill(app.page, say, form, "handoff");
    await shown(cards(app.page, say), { timeout: STEP_MS });
    await untilEnded(app.page, "ended");
    await then?.(app, say);
    return { userData, id: shownId(app.page), say };
  } finally {
    await app.close();
  }
}

/** Starts the app again on its data, at `id`. The stand-in counts its turns anew each session. */
export async function startsAgain(
  userData: string,
  [language, appearance]: Shown,
  id: string,
  turns: readonly object[],
) {
  writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
  const app = await startApp(userData, { language, appearance });
  await app.page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  await shown(app.page.locator("[data-part=feed]"), { timeout: STEP_MS });
  return app;
}
