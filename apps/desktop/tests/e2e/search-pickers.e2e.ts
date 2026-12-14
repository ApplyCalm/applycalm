// Every dropdown has a search box over its choices, as T3 Code's model picker has (owner,
// 2026-12-14). The box takes the keys when the dropdown opens, narrows the choices as the person
// types, says when none matches, and Enter picks the choice in hand. In English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts search-pickers
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { STATUSES } from "../../src/renderer/workspace/words.ts";
import { freshFolder, LIMIT, openScreen, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

/** The open dropdown's search box, once it shows, and whether it has the keys. */
async function searchOf(page: Page, say: Say): Promise<Locator> {
  const search = page.getByRole("combobox", { name: say("picker.search") });
  await shown(search);
  assert.equal(await search.evaluate((field) => field === document.activeElement), true);
  return search;
}

/** The words of the choices the open dropdown shows. */
const choicesOf = (page: Page) => page.getByRole("option").allInnerTexts();

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, the status menu's search narrows its choices`, LIMIT, async () => {
    const app = await startApp(freshFolder(`search-status-${language}`), {
      language,
      appearance: "light",
    });
    const say = messagesOf(language);
    try {
      const { page } = app;
      await openScreen(page, "workspace/tallbird");
      const trigger = page.locator("[data-part=agent] [data-part=status]");
      await trigger.click();
      const search = await searchOf(page, say);
      assert.equal((await choicesOf(page)).length, STATUSES.length);
      // The empty box runs the page's way, so its words start beside the search icon.
      const direction = () => search.evaluate((field) => getComputedStyle(field).direction);
      assert.equal(await direction(), language === "ar" ? "rtl" : "ltr");
      await search.fill("Inbox");
      assert.equal(await direction(), "ltr");
      await search.fill(say("status.archived"));
      await shownWhen(page, () => document.querySelectorAll("[role=option]").length === 1);
      assert.deepEqual(
        (await choicesOf(page)).map((words) => words.trim()),
        [say("status.archived")],
      );
      // Words no choice holds leave the list empty, and say so.
      await search.fill("qqqq");
      await shown(page.getByText(say("picker.none"), { exact: true }));
      assert.equal(await page.getByRole("option").count(), 0);
      await page.keyboard.press("Escape");
      await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
      assert.equal(await trigger.evaluate((button) => button === document.activeElement), true);
      // A press outside the list only closes it, as a press outside a menu did.
      await trigger.click();
      await searchOf(page, say);
      const box = page.locator("#composer");
      const where = await box.boundingBox();
      assert.ok(where !== null);
      await page.mouse.click(where.x + where.width / 2, where.y + where.height / 2);
      await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
      assert.equal(await box.evaluate((part) => part.contains(document.activeElement)), false);
    } finally {
      await app.close();
    }
  });

  void test(`in ${language}, the person menu searches both its groups`, LIMIT, async () => {
    const app = await startApp(freshFolder(`search-person-${language}`), {
      language,
      appearance: "light",
    });
    const say = messagesOf(language);
    try {
      const { page } = app;
      await openScreen(page, "workspace/tallbird");
      await page.locator("[data-part=person]").click();
      const search = await searchOf(page, say);
      assert.equal((await choicesOf(page)).length, 5);
      await search.fill(say("settings.appearance.dark"));
      await shownWhen(page, () => document.querySelectorAll("[role=option]").length === 1);
      // The group with no match hides its heading, and the other keeps its own.
      await shown(page.getByText(say("settings.appearance.label"), { exact: true }));
      assert.equal(
        await page.getByText(say("settings.language.label"), { exact: true }).count(),
        0,
      );
      await page.keyboard.press("Enter");
      await shownWhen(page, () => matchMedia("(prefers-color-scheme: dark)").matches);
    } finally {
      await app.close();
    }
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
