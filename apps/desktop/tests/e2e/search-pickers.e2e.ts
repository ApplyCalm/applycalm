// Every dropdown has a search box over its choices, as T3 Code's model picker has (owner,
// 2026-12-14). The box takes the keys when the dropdown opens, narrows the choices as the person
// types, says when none matches, and Enter picks the choice in hand. In English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts search-pickers
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { STATUSES } from "../../src/renderer/workspace/words.ts";
import { freshFolder, LIMIT, openScreen, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { pressLetter } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

/** The open dropdown's search box, once it shows, and whether it has the keys. */
async function searchOf(page: Page, say: Say): Promise<Locator> {
  const search = page.getByRole("combobox", { name: say("picker.search") });
  await shown(search);
  assert.equal(await search.evaluate((field) => field === document.activeElement), true);
  return search;
}

/** Holds the page's animation frames until a "frames-go" event, then runs them. */
function holdFrames(): void {
  const held = new Map<number, FrameRequestCallback>();
  const frame = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  // Below zero, so a held frame's number is never one Chromium gave.
  let last = 0;
  window.requestAnimationFrame = (callback) => {
    last -= 1;
    held.set(last, callback);
    return last;
  };
  window.cancelAnimationFrame = (id) => {
    if (!held.delete(id)) cancel(id);
  };
  addEventListener(
    "frames-go",
    () => {
      Object.assign(window, { requestAnimationFrame: frame, cancelAnimationFrame: cancel });
      for (const callback of held.values()) frame(callback);
    },
    { once: true },
  );
}

/** Whether `part` lies in an inert part of the page. */
const inert = (part: Locator) => part.evaluate((element) => element.closest("[inert]") !== null);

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
      const feed = page.locator("[data-part=feed]");
      // Each wheel the feed takes, and whether a list was open as it came.
      await feed.evaluate((part) => {
        part.dataset["wheels"] = "";
        part.addEventListener("wheel", () => {
          const open = document.querySelector("[role=listbox]") !== null;
          part.dataset["wheels"] += open ? "open " : "closed ";
        });
      });
      await page.locator("[data-part=agent] [data-part=status]").click();
      await searchOf(page, say);
      const box = await feed.boundingBox();
      assert.ok(box !== null);
      // Low in the feed, below the list that opens from the header.
      const [x, y] = [box.x + box.width / 2, box.y + box.height - 24];
      const beside = await page.evaluate(
        ([atX, atY]) => {
          const hit = document.elementFromPoint(atX, atY);
          return hit !== null && hit.closest("[data-part=picker]") === null;
        },
        [x, y] as const,
      );
      assert.equal(beside, true);
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -200);
      await page.keyboard.press("Escape");
      await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
      // The same wheel with the list closed reaches the feed, so the first one went before it.
      await page.mouse.wheel(0, -200);
      await shownWhen(page, () =>
        document
          .querySelector<HTMLElement>("[data-part=feed]")
          ?.dataset["wheels"]?.includes("closed"),
      );
      assert.equal(await feed.getAttribute("data-wheels"), "closed ");
      const root = await page.evaluate(() => {
        const scroller = document.scrollingElement;
        return scroller === null ? 0 : scroller.scrollHeight - scroller.clientHeight;
      });
      assert.equal(root, 0);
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
      // The page waits behind it, still so once the design review has read it.
      const box = page.locator("#composer");
      assert.equal(await inert(box), true);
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
      assert.equal(await inert(box), false);
      // A press outside the list only closes it, as a press outside a menu did.
      await trigger.click();
      await searchOf(page, say);
      const where = await box.boundingBox();
      assert.ok(where !== null);
      await page.mouse.click(where.x + where.width / 2, where.y + where.height / 2);
      await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
      assert.equal(await box.evaluate((part) => part.contains(document.activeElement)), false);
      assert.equal(await inert(box), false);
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
      // The first choice the letter finds is in hand, as when it is typed in the box.
      await shownWhen(page, () =>
        document.querySelector("[role=option]")?.hasAttribute("data-highlighted"),
      );
      await page.keyboard.press("Escape");
      await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
      assert.equal(await trigger.textContent(), say("status.needsYou"));
    } finally {
      await app.close();
    }
  });

  void test(
    `in ${language}, two letters typed fast on the closed menu both search`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`search-two-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await openScreen(page, "workspace/tallbird");
        // Base UI gives the search box the keys in the next frame. Frames wait until the second key
        // is in, so it comes after the list has drawn and the page behind it is inert.
        await page.evaluate(holdFrames);
        const two = say("status.applied").slice(0, 2);
        await page.locator("[data-part=agent] [data-part=status]").focus();
        await pressLetter(page, two.charAt(0));
        const { drawn, keys } = await page.evaluate(() => ({
          drawn: document.querySelector("[role=listbox]") !== null,
          keys: document.activeElement?.tagName ?? "none",
        }));
        assert.ok(drawn);
        await pressLetter(page, two.charAt(1));
        await page.evaluate(() => dispatchEvent(new Event("frames-go")));
        await shownWhen(page, () => document.activeElement?.getAttribute("role") === "combobox");
        const search = await searchOf(page, say);
        assert.equal(await search.inputValue(), two, `the keys were on ${keys}`);
        // Once the box has the letters, the page lets the keys reach it.
        const third = say("status.interview").charAt(0);
        await pressLetter(page, third);
        assert.equal(await search.inputValue(), two + third);
      } finally {
        await app.close();
      }
    },
  );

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
      assert.equal(await inert(page.locator("#composer")), false);
    } finally {
      await app.close();
    }
  });

  void test(
    `in ${language}, a list in Settings keeps the keys as Settings draws again`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`search-redraw-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await openScreen(page, "settings");
        await page.locator("[data-part=codex-effort-picker]").click();
        const search = await searchOf(page, say);
        // A new address draws Settings again, as a turn's news does, and Codex stays shown.
        await page.evaluate(() => {
          location.hash = "#preview/settings/codex";
        });
        await shownWhen(
          page,
          () => document.querySelector('[data-screen="settings/codex"]') !== null,
        );
        assert.equal(await inert(search), false);
        assert.equal(await search.evaluate((field) => field === document.activeElement), true);
        await page.keyboard.press("Escape");
        await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
        assert.equal(await inert(page.locator("[data-page-window]")), false);
        // Escape closes the list alone: Settings stays, at the page it showed.
        assert.equal(await page.evaluate(() => location.hash), "#preview/settings/codex");
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
