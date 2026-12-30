// The review reads the page by the stylesheets that apply now, also when their words stay the same.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { plantRowField } from "./plants.ts";

const neverInFront = watchFront();

void test("a sheet that begins to apply to the screen is read", LIMIT, async () => {
  const app = await startApp(freshFolder("sheet-medium"), { language: "ar", appearance: "light" });
  try {
    const { page } = app;
    const field = page.locator("input[inputmode=url]");
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet({ media: "print" });
      sheet.replaceSync("input::placeholder { text-align: end }");
      document.adoptedStyleSheets.push(sheet);
    });
    await shown(field);
    await page.evaluate(() => {
      const sheet = document.adoptedStyleSheets.at(-1);
      if (sheet !== undefined) sheet.media.mediaText = "screen";
    });
    await assert.rejects(shown(field), /input placeholder/);
  } finally {
    await app.close();
  }
});

void test(
  "a field is read at rest by the rules of a sheet that took an equal one's place",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("shown-sheet"), { language: "en", appearance: "light" });
    try {
      await shown(app.page.locator("[data-screen]"));
      await app.page.evaluate(plantRowField, "adopted" as const);
      await shown(app.page.locator("[data-screen]"));
      await app.page.evaluate(() => {
        const old = document.adoptedStyleSheets.pop();
        const equal = new CSSStyleSheet();
        equal.replaceSync([...(old?.cssRules ?? [])].map((rule) => rule.cssText).join("\n"));
        document.adoptedStyleSheets.push(equal);
        document.querySelector("#row")?.removeAttribute("hidden");
      });
      await app.page.locator("#row span").hover();
      await assert.rejects(
        shown(app.page.locator("#row")),
        /input "Kestrel"'s edge shows at 1\.\d\d to 1/,
      );
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
