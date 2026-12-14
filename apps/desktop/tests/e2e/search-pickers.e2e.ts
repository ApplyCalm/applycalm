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

/** Presses one letter as a keyboard of the language sends it, since Playwright knows only US keys. */
async function pressLetter(page: Page, letter: string): Promise<void> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchKeyEvent", { type: "keyDown", key: letter, text: letter });
    await session.send("Input.dispatchKeyEvent", { type: "keyUp", key: letter });
  } finally {
    await session.detach();
  }
}

/** The words of the choices the open dropdown shows. */
const choicesOf = (page: Page) => page.getByRole("option").allInnerTexts();

/** A dropdown on the app's page and one in Settings, by the screen that shows each. */
const PICKERS = [
  ["workspace/tallbird", "[data-part=agent] [data-part=status]"],
  ["settings", "[data-part=codex-effort-picker]"],
] as const;

/**
 * Presses `key` in the open list of the dropdown at `part`. The focus stays in the list, or the
 * list closes and its button takes the focus. It never rests on the inert page behind.
 */
async function tabIn(page: Page, say: Say, part: string, key: string): Promise<void> {
  await page.locator(part).click();
  await searchOf(page, say);
  await page.keyboard.press(key);
  await shownWhen(
    page,
    (values) => {
      const at = document.activeElement;
      if (at?.closest("[data-part=picker]")) return true;
      const closed = document.querySelector("[role=listbox]") === null;
      return closed && at === document.querySelector(String(values["part"]));
    },
    { part },
  );
  if ((await page.locator("[role=listbox]").count()) > 0) await page.keyboard.press("Escape");
  await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Tab in an open list never leaves the keys on the page`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`search-tab-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        for (const [screen, part] of PICKERS) {
          await openScreen(app.page, screen);
          await tabIn(app.page, say, part, "Tab");
          await tabIn(app.page, say, part, "Shift+Tab");
        }
      } finally {
        await app.close();
      }
    },
  );

  void test(`in ${language}, the wheel moves nothing behind an open list`, LIMIT, async () => {
    const app = await startApp(freshFolder(`search-wheel-${language}`), {
      language,
      appearance: "light",
    });
    const say = messagesOf(language);
    try {
      const { page } = app;
      await openScreen(page, "workspace/tallbird");
      await page.locator("[data-part=agent] [data-part=status]").click();
      await searchOf(page, say);
      // The wheel scrolls what a press there would reach: none of the inert feed, and the page
      // itself has nothing to scroll.
      const reached = await page.locator("[data-part=feed]").evaluate((feed) => {
        const box = feed.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        const root = document.scrollingElement;
        const scrolls = root !== null && root.scrollHeight > root.clientHeight;
        return { feed: hit !== null && feed.contains(hit), scrolls };
      });
      assert.deepEqual(reached, { feed: false, scrolls: false });
    } finally {
      await app.close();
    }
  });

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
      // The list takes its button's name, and no word in it is Base UI's English.
      await shown(page.getByRole("dialog", { name: say("workspace.status") }));
      assert.equal(await page.locator("[aria-label=Dismiss]").count(), 0);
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

  void test(`in ${language}, a key typed on the closed status menu searches`, LIMIT, async () => {
    const app = await startApp(freshFolder(`search-typed-${language}`), {
      language,
      appearance: "light",
    });
    const say = messagesOf(language);
    try {
      const { page } = app;
      await openScreen(page, "workspace/tallbird");
      const trigger = page.locator("[data-part=agent] [data-part=status]");
      await trigger.focus();
      // The first letter of Applied would pick it, and stop the turn, if the menu took it so.
      const first = say("status.applied").charAt(0);
      await pressLetter(page, first);
      const search = await searchOf(page, say);
      assert.equal(await search.inputValue(), first);
      await page.keyboard.press("Escape");
      await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
      assert.equal(await trigger.textContent(), say("status.needsYou"));
    } finally {
      await app.close();
    }
  });

  void test(`in ${language}, Settings waits behind a list opened in it`, LIMIT, async () => {
    const app = await startApp(freshFolder(`search-settings-${language}`), {
      language,
      appearance: "light",
    });
    const say = messagesOf(language);
    try {
      const { page } = app;
      await openScreen(page, "settings");
      const where = await page.getByRole("button", { name: say("settings.close") }).boundingBox();
      assert.ok(where !== null);
      await page.locator("[data-part=codex-effort-picker]").click();
      await searchOf(page, say);
      const settings = page.locator("[data-page-window]");
      assert.equal(await settings.evaluate((window) => window.closest("[inert]") !== null), true);
      // A press on Settings' Close only closes the list, as a press beside a dialog would.
      await page.mouse.click(where.x + where.width / 2, where.y + where.height / 2);
      await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
      assert.match(page.url(), /#preview\/settings$/);
      assert.equal(await settings.evaluate((window) => window.closest("[inert]") === null), true);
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
