import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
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
import { messagesOf } from "./messages.ts";
import { atEnd, detailFacts } from "./thread-steps.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/live-step", import.meta.url));
mkdirSync(shots, { recursive: true });

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a live step opens when its first field name arrives late`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`live-step-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await openScreen(page, "workspace/kestrel/fillingUnnamed");
        const words = messagesOf(language)("feed.filledFields");
        const row = page.locator("[data-part=step]").filter({ hasText: words });
        await shown(row);
        assert.equal(await row.locator("bdi").count(), 0);
        const button = row.getByRole("button");
        assert.equal(await button.count(), 0);
        // Keep the same run and step mounted as the live feed does between field updates.
        const original = await row.evaluateHandle((element) => element);
        await page.evaluate(() => {
          location.hash = "#preview/workspace/kestrel/fillingNamed";
        });
        await shown(row.locator("bdi"));
        assert.ok(await original.evaluate((element) => element.isConnected));
        await original.dispose();
        assert.deepEqual(await page.evaluate(detailFacts, words), { lines: 1, cut: true });
        assert.equal(await button.count(), 1);
        await shownWhen(page, atEnd);
        await button.press("Enter");
        await shown(row.locator("[aria-expanded=true]"));
        const opened = await page.evaluate(detailFacts, words);
        assert.ok(opened.lines > 1);
        assert.equal(opened.cut, false);
        await shownWhen(page, atEnd, {}, { timeout: 3000 });
        await page.screenshot({ path: join(shots, `${language}-open.png`) });
        const label = await row.getByText(words, { exact: true }).boundingBox();
        const detail = await row.locator("bdi").boundingBox();
        assert.ok(label && detail);
        assert.ok(detail.y >= label.y + label.height, "The detail needs its own line");
        const start = (box: { x: number; width: number }) =>
          language === "en" ? box.x : box.x + box.width;
        assert.ok(Math.abs(start(label) - start(detail)) < 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
