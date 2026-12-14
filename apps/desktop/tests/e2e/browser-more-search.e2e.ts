// The search box of the browser's More menu, as every dropdown has (owner, 2026-12-14): it narrows
// the looks as the person types and says when none matches, and a letter typed on More opens the
// menu with the letter in it, over the page's still picture. In English and Arabic, against the
// local form server, with no agent.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts browser-more-search
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { pressLetter } from "./job-steps.ts";
import {
  AR,
  EN,
  focusLeft,
  looksShown,
  menuOf,
  moreOf,
  openLooks,
  openTold,
  still,
  told,
  typeOnMore,
  watchMenu,
} from "./more-steps.ts";
import { holdFrames, inert, searchOf } from "./picker-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const TOLD = forms.pageUrl("told-scheme");
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "more-search",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const LOOKS = [
  ["en", EN, "light"],
  ["en", EN, "dark"],
  ["ar", AR, "light"],
  ["ar", AR, "dark"],
] as const;

for (const [language, words, appearance] of LOOKS) {
  void test(
    `More's search narrows its looks, and a letter on More opens it (${language}, ${appearance})`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`more-search-${language}-${appearance}`), {
        language,
        appearance,
        // Dark for the browser's pages, so a page told light shows the look picked here.
        browserLook: "dark",
      });
      try {
        await openTold(app, words, TOLD, "dark");
        await openLooks(app, words);
        // The page behind waits, as behind every open list (Question 82).
        assert.equal(await inert(moreOf(app, words)), true);
        await app.page.screenshot({ path: join(shots, `${language}-${appearance}-menu.png`) });
        const search = app.page.getByRole("combobox", { name: words.say("picker.search") });
        await search.fill(words.typed);
        assert.deepEqual(await looksShown(app, 1), [words.light]);
        await search.fill("qqq");
        await shown(menuOf(app).getByText(words.say("picker.none"), { exact: true }));
        assert.equal(await menuOf(app).getByRole("option").count(), 0);
        await app.page.keyboard.press("Escape");
        await shown(menuOf(app), { state: "detached" });
        await shown(still(app), { state: "detached" });
        // A letter typed on More opens it with the letter in its search, over the page's picture.
        // The frames wait, so the next letter comes as the menu draws, once the page behind is inert
        // and before the search box has the keys.
        const [first = "", second = ""] = words.typed;
        await moreOf(app, words).focus();
        await app.page.evaluate(holdFrames);
        const menu = await app.page.evaluateHandle(watchMenu, STEP_MS);
        await pressLetter(app.page, first);
        assert.equal(await menu.evaluate((seen) => seen.over), true);
        await app.page.evaluate(focusLeft, STEP_MS);
        await pressLetter(app.page, second);
        await app.page.evaluate(() => dispatchEvent(new Event("frames-go")));
        assert.equal(await (await searchOf(app.page, words.say)).inputValue(), words.typed);
        assert.deepEqual(await looksShown(app, 1), [words.light]);
        assert.equal(await still(app).count(), 1);
        await app.page.keyboard.press("Enter");
        await shown(told(app, "light"));
        await shown(menuOf(app), { state: "detached" });
      } finally {
        await app.close();
      }
    },
  );
}

for (const [language, words] of [
  ["en", EN],
  ["ar", AR],
] as const) {
  void test(
    `a letter typed on More before its picture comes stays through a press, and Escape drops it (${language})`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`more-wait-${language}`), {
        language,
        appearance: "light",
      });
      try {
        await openTold(app, words, TOLD);
        const [first = "", second = ""] = words.typed;
        // A press opens the list a frame after it. A letter typed in that frame, while the
        // picture is taken, stays in the search.
        const box = await moreOf(app, words).boundingBox();
        if (box === null) throw new Error("More is not drawn");
        await app.page.evaluate(holdFrames);
        await app.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await app.page.evaluate(typeOnMore, { keys: [first], frames: true });
        assert.equal(await (await searchOf(app.page, words.say)).inputValue(), first);
        await app.page.keyboard.press("Escape");
        await shown(menuOf(app), { state: "detached" });
        // Escape before the picture comes drops the letter, and no menu opens for it.
        await moreOf(app, words).focus();
        await app.page.evaluate(typeOnMore, { keys: [first, "Escape"], frames: false });
        await pressLetter(app.page, second);
        assert.equal(await (await searchOf(app.page, words.say)).inputValue(), second);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
