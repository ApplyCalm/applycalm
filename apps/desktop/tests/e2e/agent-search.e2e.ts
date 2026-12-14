// The agent picker's search and keys, as T3 Code's model picker has them: a box over the accounts
// and models that narrows both (ModelPickerContent.tsx), and the keys of the reasoning levels and
// the speeds (ComposerModelEffort.tsx). On made-up data in English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts agent-search
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import {
  BARE_MODEL as BARE,
  LONG_ACCOUNT,
  SLOW_MODEL as SLOW,
} from "../../src/renderer/preview/data/picker.ts";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import { freshFolder, LIMIT, openScreen, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { pressLetter } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { holdFrames, inert, searchOf } from "./picker-steps.ts";

const neverInFront = watchFront();
const [, SIDE] = ACCOUNTS;

const pickerOf = (page: Page) => page.locator("[data-part=agent-picker]");
const popupOf = (page: Page) => page.locator("[data-part=agent-popup]");
/** The words of the accounts and models the open picker lists. */
const choicesOf = (page: Page) => popupOf(page).getByRole("option").allInnerTexts();
const effortOf = (say: Say, level: string) => say(`settings.providers.effort.${level}`);

/** Waits until the focus is on the open picker's search box. */
const inSearch = (page: Page) =>
  shownWhen(page, () => document.activeElement?.getAttribute("role") === "combobox");

/** Waits until the focus is on the level or speed whose words are `name`. */
const onChoice = (page: Page, name: string) =>
  shownWhen(
    page,
    (values) => {
      const at = document.activeElement;
      const words = at?.querySelector("[title]")?.getAttribute("title");
      return at?.getAttribute("role") === "radio" && words === values["name"];
    },
    { name },
  );

async function openKestrel(language: "en" | "ar", name: string) {
  const app = await startApp(freshFolder(`agent-search-${name}-${language}`), {
    language,
    appearance: "light",
  });
  await openScreen(app.page, "workspace/kestrel/agent");
  return app;
}

/** The box narrows the accounts and the models together, and says when nothing matches. */
async function narrows(page: Page, say: Say): Promise<void> {
  await pickerOf(page).click();
  const search = await searchOf(page, say);
  // The page waits behind the open picker, as it does behind every list (Question 82).
  const box = page.getByRole("textbox", { name: say("composer.label") });
  assert.equal(await inert(box), true);
  // The picker keeps its height as the list narrows, so the box does not move under the typing.
  const height = () => popupOf(page).evaluate((popup) => popup.getBoundingClientRect().height);
  const tall = await height();
  await search.fill(BARE.slice(-4));
  assert.deepEqual(await choicesOf(page), [BARE]);
  assert.equal(await height(), tall);
  if (SIDE === undefined) throw new Error("The preview has no second account");
  await search.fill(SIDE.name.slice(0, 4));
  assert.deepEqual(await choicesOf(page), [SIDE.name, LONG_ACCOUNT.name]);
  await search.fill("zzz");
  await shown(popupOf(page).getByText(say("picker.none"), { exact: true }));
  assert.deepEqual(await choicesOf(page), []);
  // An account Enter picks empties the box, so the list shows that account's models.
  await search.fill(say("composer.ownCodex"));
  assert.deepEqual(await choicesOf(page), [say("composer.ownCodex")]);
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(say("composer.ownCodex")));
  assert.equal(await search.inputValue(), "");
  await shown(popupOf(page).getByRole("option", { name: "GPT-6.2-Astra" }));
  await inSearch(page);
  await page.keyboard.press("Escape");
  await shown(popupOf(page), { state: "hidden" });
  assert.equal(await inert(box), false);
}

/**
 * A model Enter picks gives the focus to its levels. Up, Down and a letter move through them, and
 * Tab goes round the picker's stops: the box, the picked level and each speed.
 */
async function movesByKeys(page: Page, say: Say): Promise<void> {
  await pickerOf(page).click();
  const search = await searchOf(page, say);
  await search.fill("sol");
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText("GPT-6.2-Sol"));
  await onChoice(page, effortOf(say, "high"));
  await page.keyboard.press("ArrowDown");
  await onChoice(page, effortOf(say, "xhigh"));
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(effortOf(say, "xhigh")));
  // A letter moves to the next level whose name starts with it, from the one in hand onwards.
  const letter = effortOf(say, "low").charAt(0);
  const after = ["max", "low", "medium", "high", "xhigh"].map((level) => effortOf(say, level));
  const found = after.find((name) => name.toLowerCase().startsWith(letter.toLowerCase()));
  assert.ok(found !== undefined);
  await pressLetter(page, letter);
  await onChoice(page, found);
  await page.keyboard.press("Shift+Tab");
  await inSearch(page);
  await page.keyboard.press("Tab");
  await onChoice(page, effortOf(say, "xhigh"));
  const standard = say("settings.providers.speed.standard");
  const fast = say("settings.providers.speed.fast");
  await page.keyboard.press("Tab");
  await onChoice(page, standard);
  await page.keyboard.press("Tab");
  await onChoice(page, fast);
  await page.keyboard.press("Tab");
  await inSearch(page);
  await page.keyboard.press("Shift+Tab");
  await onChoice(page, fast);
  await page.keyboard.press("Shift+Tab");
  // Space picks a speed, as Enter does.
  await page.keyboard.press("Space");
  await shown(pickerOf(page).getByText(say("composer.fastOn"), { exact: true }), {
    state: "hidden",
  });
  await page.keyboard.press("Escape");
  await shown(popupOf(page), { state: "hidden" });
}

/**
 * A letter typed on the closed button opens the picker with it in the box, and letters typed
 * while it opens on mod+Shift+M all reach the box. The box empties as the picker closes.
 */
async function typedAsItOpens(page: Page, say: Say): Promise<void> {
  await pickerOf(page).focus();
  await pressLetter(page, "f");
  const search = await searchOf(page, say);
  assert.equal(await search.inputValue(), "f");
  await page.keyboard.press("Escape");
  await shown(popupOf(page), { state: "hidden" });
  await pickerOf(page).click();
  assert.equal(await (await searchOf(page, say)).inputValue(), "");
  await page.keyboard.press("Escape");
  await shown(popupOf(page), { state: "hidden" });
  // From the message box too, and none of the letters stays there. The frames wait until both
  // letters are in, so they come before the search box can take the keys.
  const message = page.getByRole("textbox", { name: say("composer.label") });
  await message.focus();
  await page.evaluate(holdFrames);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await pressLetter(page, "f");
  await pressLetter(page, "l");
  await page.evaluate(() => dispatchEvent(new Event("frames-go")));
  await inSearch(page);
  assert.equal(await (await searchOf(page, say)).inputValue(), "fl");
  assert.deepEqual(await choicesOf(page), [SLOW]);
  assert.equal(await message.inputValue(), "");
}

const STEPS = [
  ["the search narrows the accounts and the models", "narrows", narrows],
  ["the keys move between the models, the levels and the speeds", "keys", movesByKeys],
  ["letters typed as the picker opens all search", "typed", typedAsItOpens],
] as const;

for (const language of ["en", "ar"] as const)
  for (const [title, name, steps] of STEPS)
    void test(`in ${language}, ${title}`, LIMIT, async () => {
      const app = await openKestrel(language, name);
      try {
        await steps(app.page, messagesOf(language));
      } finally {
        await app.close();
      }
    });

void test("the app never came to the front while the tests ran", neverInFront);
