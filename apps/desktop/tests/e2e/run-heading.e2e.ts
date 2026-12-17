import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { drawn } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";
import { atEnd } from "./thread-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/run-heading");
mkdirSync(shots, { recursive: true });

function position(button: Element) {
  const feed = button.closest("[data-part=feed]");
  if (!feed) throw new Error("No feed around the heading");
  const view = feed.getBoundingClientRect();
  const box = button.getBoundingClientRect();
  return { top: box.top - view.top, bottom: view.bottom - box.bottom };
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, opening a finished run at the end keeps its heading in place`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`run-heading-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await openScreen(page, "workspace/kestrel/heldSent");
        const line = language === "en" ? "Another project" : "مشروع آخر";
        await page.locator("#composer").fill(Array.from({ length: 12 }, () => line).join("\n"));
        await drawn(page);
        const run = page.locator("[data-part=run]").last();
        const heading = run.locator(":scope > button");
        const end = page.getByRole("button", { name: say("feed.toEnd") });
        await shown(heading);
        assert.ok(await page.evaluate(atEnd));
        const before = await heading.evaluate(position);
        assert.ok(before.top >= 0 && before.bottom >= 0, JSON.stringify(before));
        if (language === "en") await heading.click();
        else await heading.press("Enter");
        await shown(run.locator("[data-part=step]").first());
        await drawn(page);
        assert.deepEqual(await heading.evaluate(position), before);
        await shown(end);
        await heading.press("Space");
        await drawn(page);
        assert.equal(await heading.getAttribute("aria-expanded"), "false");
        assert.ok(await page.evaluate(atEnd));
        assert.equal(await end.count(), 0);
        await page.locator("#composer").clear();
        await setPageSize(page, { width: 1280, height: 800 });
        await drawn(page);
        await heading.click();
        await shown(end);
        await page.screenshot({ path: join(shots, `${language}-opened.png`) });
      } finally {
        await app.close();
      }
    },
  );
}

void test("the end still follows a live run when an earlier run opens", LIMIT, async () => {
  const app = await startApp(freshFolder("run-heading-live"), {
    language: "en",
    appearance: "light",
  });
  try {
    const { page } = app;
    await openScreen(page, "workspace/kestrel/heldNotSent");
    const runs = page.locator("[data-part=run]");
    const previous = runs.nth(-2);
    const heading = previous.locator(":scope > button");
    await shown(heading);
    assert.ok(await page.evaluate(atEnd));
    await heading.click();
    await shown(previous.locator("[data-part=step]").first());
    await drawn(page);
    assert.ok(await page.evaluate(atEnd));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
