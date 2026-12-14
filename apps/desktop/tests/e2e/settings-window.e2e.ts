// The Settings window, as T3 Code's: it opens over the page it was opened from, and Close, Escape
// and a press beside it go back to that page. A dialog inside it closes alone on one Escape, and
// the next Escape closes the window. In English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts settings-window
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { freshFolder, LIMIT, openScreen, shown, shownAt, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const LANGUAGES = ["en", "ar"] as const satisfies readonly Language[];

const windowOf = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("frame.settings"), exact: true });

/** Whether the element of `locator` has the keyboard's focus. */
const focused = (locator: Locator) =>
  locator.evaluate((element) => element === document.activeElement);

for (const language of LANGUAGES)
  void test(
    `in ${language}, Close, Escape and a press beside Settings go back to the page behind it`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`settings-window-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        const settings = windowOf(page, say);
        const link = page.getByRole("link", { name: say("frame.settings"), exact: true });
        const open = async () => {
          await page.evaluate(() => {
            location.hash = "answers";
          });
          await shownAt(page, /#answers$/);
          await link.focus();
          await page.keyboard.press("Enter");
          await shown(settings.getByRole("heading", { name: say("settings.providers.title") }));
        };
        const closed = async () => {
          await shown(settings, { state: "hidden" });
          await shownAt(page, /#answers$/);
        };
        await open();
        await settings.getByRole("button", { name: say("settings.close") }).click();
        await closed();
        await open();
        await page.keyboard.press("Escape");
        await closed();
        // As T3 Code's, the window gives the keyboard back to what opened it.
        assert.equal(await focused(link), true);
        await open();
        const height = await page.evaluate(() => innerHeight);
        await page.mouse.click(8, height - 8);
        await closed();
      } finally {
        await app.close();
      }
    },
  );

void test(
  "Settings opened as the app starts lies over a new application, which Close shows",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await startApp(freshFolder("settings-window-start"), {
      language: "en",
      appearance: "light",
    });
    try {
      const { page } = app;
      // The query makes it a load of the page, as at the app's start, not a move inside it.
      await page.goto("applycalm://app/index.html?start#settings/general");
      const settings = windowOf(page, say);
      await shown(settings.locator("[data-section=general]"));
      assert.equal(await page.locator("h1").textContent(), say("start.newApplication"));
      await settings.getByRole("button", { name: say("settings.close") }).click();
      await shown(settings, { state: "hidden" });
      await shown(page.getByRole("heading", { level: 1, name: say("start.newApplication") }));
    } finally {
      await app.close();
    }
  },
);

/** A dialog that opens inside Settings: the page it is on, the button that opens it, and it. */
const INSIDE = [
  ["settings/codex/accounts", "settings.providers.addAccount", "dialog", "addAccountTitle"],
  ["settings/codex/custom", "settings.providers.resetCodex", "alertdialog", "resetCodexTitle"],
] as const;

for (const language of LANGUAGES)
  void test(
    `in ${language}, one Escape closes a dialog inside Settings, and the next closes Settings`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`settings-window-inside-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        const settings = windowOf(page, say);
        for (const [screen, opener, role, title] of INSIDE) {
          await openScreen(page, screen);
          const button = settings.getByRole("button", { name: say(opener) });
          await button.focus();
          await page.keyboard.press("Enter");
          const inside = page.getByRole(role, { name: say(`settings.providers.${title}`) });
          await shown(inside);
          await page.keyboard.press("Escape");
          await shown(inside, { state: "hidden" });
          assert.equal(await settings.isVisible(), true, `Escape closed Settings on ${screen}`);
          assert.equal(await focused(button), true);
          await page.keyboard.press("Escape");
          await shown(settings, { state: "hidden" });
          await shownAt(page, /#preview\/workspace\/new$/);
        }
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
