// The agent picker's search and keys, as T3 Code's model picker has them: a box over the accounts
// and models that narrows both (ModelPickerContent.tsx), and the keys of the reasoning levels and
// the speeds (ComposerModelEffort.tsx). On made-up data.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts agent-search
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import {
  BARE_MODEL as BARE,
  LONG_ACCOUNT,
  MODELS_LATER,
  PICKS_LATER,
  PLAIN_MODEL as PLAIN,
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
/**
 * The names of the rows in sight. A row also draws its account's initial on its mark, and a model's
 * row its account's name, both hidden from a screen reader.
 */
const choicesOf = (page: Page) =>
  popupOf(page).getByRole("option").locator(".truncate:not([aria-hidden])").allInnerTexts();
const effortOf = (say: Say, level: string) => say(`settings.providers.effort.${level}`);
const heightOf = (page: Page) =>
  popupOf(page).evaluate((popup) => popup.getBoundingClientRect().height);
const isOpen = async (page: Page) => (await popupOf(page).getAttribute("data-open")) !== null;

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

/** Waits until the focus is on Done, the picker's last stop. */
const onDone = (page: Page, say: Say) =>
  shown(
    popupOf(page)
      .getByRole("button", { name: say("composer.pickDone"), exact: true })
      .and(page.locator(":focus")),
  );

/** The first of `levels` whose name starts with Low's first letter, as that letter moves on. */
function byLowsLetter(say: Say, levels: readonly string[]): { letter: string; found: string } {
  const letter = effortOf(say, "low").charAt(0);
  const found = levels
    .map((level) => effortOf(say, level))
    .find((name) => name.toLowerCase().startsWith(letter.toLowerCase()));
  assert.ok(found !== undefined);
  return { letter, found };
}

/** Counts each time a part of the page turns inert or live from now on. */
const watchInert = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    root.dataset["inertFlips"] = "0";
    new MutationObserver((changes) => {
      root.dataset["inertFlips"] = String(Number(root.dataset["inertFlips"]) + changes.length);
    }).observe(document.body, { attributeFilter: ["inert"], subtree: true });
  });
const inertFlips = (page: Page) =>
  page.evaluate(() => Number(document.documentElement.dataset["inertFlips"]));

/** Runs the page's next two frames, so a step the page had put off to its next frame is done. */
const nextFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      }),
  );

/** An Escape that ends a composition, as an input method sends it. */
const composingEscape = (search: Locator) =>
  search.evaluate((field) =>
    field.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );

async function openKestrel(name: string) {
  const app = await startApp(freshFolder(`agent-search-${name}`), {
    language: "en",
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
  // The picker keeps its height as the list narrows, so the box does not move under the typing,
  // and the page behind stays inert throughout.
  const tall = await heightOf(page);
  await watchInert(page);
  await search.fill(BARE.slice(-4));
  assert.deepEqual(await choicesOf(page), [BARE]);
  assert.equal(await heightOf(page), tall);
  assert.equal(await inertFlips(page), 0);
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
  // An Escape that ends a composition leaves the picker open, as it leaves every popup.
  await composingEscape(search);
  assert.equal(await isOpen(page), true);
  await page.keyboard.press("Escape");
  await shown(popupOf(page), { state: "hidden" });
  assert.equal(await inert(box), false);
}

/**
 * A model Enter picks gives the focus to its levels, the model in use too. Up, Down and a letter
 * move through them, and Tab goes round the picker's stops: the box, the picked level and each
 * speed, and Done.
 */
async function movesByKeys(page: Page, say: Say): Promise<void> {
  await pickerOf(page).click();
  const search = await searchOf(page, say);
  await search.fill("astra");
  await shown(popupOf(page).getByRole("option", { name: "GPT-6.2-Astra" }));
  await page.keyboard.press("Enter");
  await onChoice(page, effortOf(say, "high"));
  await shown(pickerOf(page).getByText("GPT-6.2-Astra"));
  await search.fill("sol");
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText("GPT-6.2-Sol"));
  await onChoice(page, effortOf(say, "high"));
  await page.keyboard.press("ArrowDown");
  await onChoice(page, effortOf(say, "xhigh"));
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(effortOf(say, "xhigh")));
  // A letter moves to the next level whose name starts with it, from the one in hand onwards.
  const { letter, found } = byLowsLetter(say, ["max", "low", "medium", "high", "xhigh"]);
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
  await onDone(page, say);
  await page.keyboard.press("Tab");
  await inSearch(page);
  await page.keyboard.press("Shift+Tab");
  await onDone(page, say);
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
 * Tab goes round the picker for a model with no speed too: from a level the keys moved to, which
 * is no stop of its own, and Shift+Tab from the picker itself, which a click on a heading focuses.
 */
async function roundWithoutSpeed(page: Page, say: Say): Promise<void> {
  await pickerOf(page).click();
  const search = await searchOf(page, say);
  await search.fill(PLAIN.slice(-5));
  await shown(popupOf(page).getByRole("option", { name: PLAIN }));
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(PLAIN));
  // Kestrel's agent reasons at High, which this model lacks, so its first level has the focus.
  await onChoice(page, effortOf(say, "low"));
  await page.keyboard.press("ArrowDown");
  await onChoice(page, effortOf(say, "medium"));
  await page.keyboard.press("Tab");
  await onDone(page, say);
  await page.keyboard.press("Tab");
  await inSearch(page);
  await popupOf(page).getByText(say("composer.reasoning"), { exact: true }).click();
  await page.keyboard.press("Shift+Tab");
  await onDone(page, say);
  await page.keyboard.press("Enter");
  await shown(popupOf(page), { state: "hidden" });
}

/**
 * A model picked before the app has taken it gives the focus to its own levels once it has, unless
 * the picker closed in between.
 */
async function levelsAfterLatePick(page: Page, say: Say): Promise<void> {
  await openScreen(page, "workspace/kestrel/agentPicksLater");
  await pickerOf(page).click();
  const search = await searchOf(page, say);
  await search.fill(PLAIN.slice(-5));
  await shown(popupOf(page).getByRole("option", { name: PLAIN }));
  await page.keyboard.press("Enter");
  // Until the app takes the pick the column holds the old model's levels, so the box keeps the keys.
  await nextFrames(page);
  assert.equal(await search.evaluate((field) => field === document.activeElement), true);
  await page.evaluate((event) => dispatchEvent(new Event(event)), PICKS_LATER);
  await shown(pickerOf(page).getByText(PLAIN));
  await onChoice(page, effortOf(say, "low"));
  await search.fill("astra");
  await shown(popupOf(page).getByRole("option", { name: "GPT-6.2-Astra" }));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await shown(popupOf(page), { state: "hidden" });
  await pickerOf(page).click();
  const again = await searchOf(page, say);
  await page.evaluate((event) => dispatchEvent(new Event(event)), PICKS_LATER);
  await shown(pickerOf(page).getByText("GPT-6.2-Astra"));
  await nextFrames(page);
  assert.equal(await again.evaluate((field) => field === document.activeElement), true);
}

/** The picker is as tall while the account's models are read as once they come, or a search narrows them. */
async function staysAsTall(page: Page, say: Say): Promise<void> {
  await openScreen(page, "workspace/kestrel/agentLater");
  await pickerOf(page).click();
  const search = await searchOf(page, say);
  await shown(popupOf(page).getByText(say("composer.checkingModels")));
  const tall = await heightOf(page);
  await search.fill("t");
  await page.evaluate((values) => dispatchEvent(new CustomEvent(values.event, values)), {
    event: MODELS_LATER,
    detail: "models",
  });
  await shown(popupOf(page).getByRole("option", { name: SLOW }));
  assert.equal(await heightOf(page), tall);
  await search.fill(BARE.slice(-4));
  assert.deepEqual(await choicesOf(page), [BARE]);
  assert.equal(await heightOf(page), tall);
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

/**
 * A level clicked while the picker opens, before the box takes the keys, keeps them: a letter
 * then moves through the levels.
 */
async function clickedAsItOpens(page: Page, say: Say): Promise<void> {
  await page.getByRole("textbox", { name: say("composer.label") }).focus();
  await page.evaluate(holdFrames);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  const medium = effortOf(say, "medium");
  const level = popupOf(page).locator("[data-part=agent-efforts] [role=radio]", {
    has: page.getByTitle(medium, { exact: true }),
  });
  // The page's frames wait, so the pointer goes without waiting for the picker to stand still.
  await level.click({ force: true });
  await page.evaluate(() => dispatchEvent(new Event("frames-go")));
  await onChoice(page, medium);
  const { letter, found } = byLowsLetter(say, ["high", "xhigh", "max", "low", "medium"]);
  await pressLetter(page, letter);
  await onChoice(page, found);
}

const STEPS = [
  ["the search narrows the accounts and the models", "narrows", narrows],
  ["the keys move between the models, the levels and the speeds", "keys", movesByKeys],
  ["Tab goes round a model with no speed", "round", roundWithoutSpeed],
  ["a model's levels take the focus once the app has the pick", "late", levelsAfterLatePick],
  ["the picker keeps its height as the models come", "height", staysAsTall],
  ["letters typed as the picker opens all search", "typed", typedAsItOpens],
  ["a level clicked as the picker opens keeps the keys", "clicked", clickedAsItOpens],
] as const;

for (const [title, name, steps] of STEPS)
  void test(`in en, ${title}`, LIMIT, async () => {
    const app = await openKestrel(name);
    try {
      await steps(app.page, messagesOf("en"));
    } finally {
      await app.close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
