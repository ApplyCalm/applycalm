// What the pages that build a CV and import one keep of the person's work, in the real app
// (ARCHITECTURE §7, step 1): a begun answer as the app's language changes, a file window that can't
// open, and two drops in a row. The AI is a scripted stand-in, which no step here starts.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts cv-build-keeps
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { CHANNELS } from "../../src/shared/bridge.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { button, link, picturesIn, WINDOW, words } from "./cv-build-way.ts";
import { dropEach } from "./cv-drop.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import { FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
/** Each language by its own name, as the choice in Settings has it. */
const NAMES = { en: "English", ar: "العربية" };
const pictures = picturesIn("cv-build-keeps");

/** The CVs page of a person with none leads to the ways to build one. */
async function begins(page: Page, say: Say) {
  await goTo(page, "#cv");
  await link(page, say("cvBuild.build")).click();
  await shown(words(page, say("cvBuild.start.question")), { timeout: STEP_MS });
}

for (const [language, other] of [
  ["en", "ar"],
  ["ar", "en"],
] as const) {
  void test(
    `begun in ${language}, an answer stays as the language changes, and files that don't open say so`,
    LIMIT,
    async () => {
      const [say, says] = [messagesOf(language), messagesOf(other)];
      const app = await startApp(
        freshFolder(`cv-build-keeps-${language}`),
        { language, appearance: language === "en" ? "light" : "dark" },
        { main: join(import.meta.dirname, "limit-main.ts") },
      );
      const { page } = app;
      const picture = pictures(page, language);
      try {
        await setPageSize(page, WINDOW);
        await begins(page, say);
        await page.evaluate((said) => console.info(said), FAILS + CHANNELS.chooseCvFiles);
        await button(page, say("cvBuild.start.fileGo")).click();
        await shown(page.getByRole("alert").getByText(say("import.failedTitle")), {
          timeout: STEP_MS,
        });
        await picture("window-not-open");
        await shown(button(page, say("import.choose")));
        await dropEach(page, ["first.pdf", "second.pdf"]);
        for (const file of ["first.pdf", "second.pdf"])
          await shown(page.getByText(file, { exact: true }), { timeout: STEP_MS });
        await button(page, say("import.removeAll")).click();
        await shown(button(page, say("import.choose")), { timeout: STEP_MS });

        await begins(page, say);
        await button(page, say("cvBuild.start.nothingGo")).click();
        await shown(words(page, say("cvBuild.asks.contact")), { timeout: STEP_MS });
        await page.getByLabel(say("cvBuild.asks.answer")).fill("Rana Example, Leeds");
        await openSettings(page, "general");
        await page.getByRole("radio", { name: NAMES[other], exact: true }).click();
        await shown(page.getByText(says("settings.language.label"), { exact: true }).first(), {
          timeout: STEP_MS,
        });
        // Settings opens over the page, so only another page takes the question off the screen.
        await goTo(page, "#cv");
        await shown(link(page, says("cvBuild.build")), { timeout: STEP_MS });
        await goTo(page, "#cv/build");
        await shown(words(page, says("cvBuild.asks.contact")), { timeout: STEP_MS });
        const answer = page.getByLabel(says("cvBuild.asks.answer"));
        await shown(answer, { timeout: STEP_MS });
        assert.equal(await answer.inputValue(), "Rana Example, Leeds");
        await picture("answer-kept");
      } finally {
        await app.close();
      }
    },
  );
}

after(() => {
  neverInFront();
});
