import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { drawn } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";
import { holdFrames, inert, searchOf } from "./picker-steps.ts";

const neverInFront = watchFront();

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, two quick Escapes close the person menu and sidebar in order`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`sidebar-escape-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await openScreen(page, "workspace");
        await page.locator("[data-part=sidebar-button]").click();
        const sidebar = page.locator("[data-overlay]");
        const person = sidebar.locator("[data-part=person]");
        await shown(person);
        await person.click();
        const say = messagesOf(language);
        await searchOf(page, say);
        assert.ok(await inert(sidebar));
        // Both presses arrive before the next frame can finish closing the menu.
        await page.evaluate(holdFrames);
        try {
          await page.keyboard.press("Escape");
          assert.equal(await sidebar.count(), 1);
          assert.equal(await person.getAttribute("aria-expanded"), "false");
          assert.equal(await person.evaluate((button) => button === document.activeElement), true);
          await page.keyboard.press("Escape");
        } finally {
          await page.evaluate(() => dispatchEvent(new Event("frames-go")));
        }
        await drawn(page);
        await page.screenshot({
          path: fileURLToPath(
            new URL(`../../dist/e2e/sidebar-escape/${language}.png`, import.meta.url),
          ),
          scale: "css",
        });
        assert.equal(await sidebar.count(), 0);
        const status = page.locator("[data-part=status]");
        assert.equal(await inert(status), false);
        await status.click();
        await searchOf(page, say);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, Escape discards a filtered status when the menu reopens`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`reopen-status-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        const say = messagesOf(language);
        await openScreen(page, "workspace");
        const trigger = page.locator("[data-part=status]");
        const highlight = page.locator("[role=option][data-highlighted]");
        await trigger.click();
        const search = await searchOf(page, say);
        assert.deepEqual(await highlight.allTextContents(), [say("status.ready")]);
        await search.fill(say("status.archived"));
        await shown(highlight.getByText(say("status.archived"), { exact: true }));
        await page.keyboard.press("Escape");
        await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
        await trigger.click();
        const reopened = await searchOf(page, say);
        assert.equal(await reopened.inputValue(), "");
        assert.deepEqual(await highlight.allTextContents(), [say("status.ready")]);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
