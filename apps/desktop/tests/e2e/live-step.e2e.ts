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
import { agent, agentEdge, drag, middle, wide, widthOf } from "./frame-steps.ts";
import { messagesOf } from "./messages.ts";
import { farFromStart } from "./page-facts.ts";
import { atEnd, detailFacts, growNewest, readBack } from "./thread-steps.ts";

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
        assert.deepEqual(await page.evaluate(farFromStart), []);
      } finally {
        await app.close();
      }
    },
  );
}

void test("widening the pane gives a field name the chevron's room back", LIMIT, async () => {
  const app = await startApp(freshFolder("step-room"), { language: "en", appearance: "light" });
  try {
    const { page } = app;
    await setPageSize(page, { width: 960, height: 640 });
    await openScreen(page, "workspace/kestrel/fillingUnnamed");
    const words = messagesOf("en")("feed.filledFields");
    const row = page.locator("[data-part=step]").filter({ hasText: words });
    await shown(row);
    await page.evaluate(() => {
      location.hash = "#preview/workspace/kestrel/filling";
    });
    const button = row.getByRole("button");
    await shown(button, { timeout: 3000 });
    const extra = await row.locator("bdi").evaluate((field) => {
      const chevron = field.nextElementSibling;
      if (!chevron) throw new Error("Expected a clipped step with a chevron");
      return (
        field.scrollWidth -
        field.clientWidth -
        Math.round(chevron.getBoundingClientRect().width / 2)
      );
    });
    assert.ok(extra > 0);
    const width = await widthOf(agent(page));
    await drag(page, await middle(agentEdge(page)), extra);
    await wide(page, "agent", width + extra);
    await shown(button, { state: "detached", timeout: 3000 });
    assert.deepEqual(await page.evaluate(detailFacts, words), { lines: 1, cut: false });
    await drag(page, await middle(agentEdge(page)), -extra);
    await wide(page, "agent", width);
    await shown(button);
    assert.deepEqual(await page.evaluate(detailFacts, words), { lines: 1, cut: true });
  } finally {
    await app.close();
  }
});

void test("opening a step above newer activity keeps the feed following", LIMIT, async () => {
  const app = await startApp(freshFolder("step-follow"), { language: "en", appearance: "light" });
  try {
    const { page } = app;
    await setPageSize(page, { width: 960, height: 640 });
    await openScreen(page, "workspace/kestrel/fillingNamed");
    const words = messagesOf("en")("feed.filledFields");
    const row = page.locator("[data-part=step]").filter({ hasText: words });
    const button = row.getByRole("button");
    await shown(button);
    // Leave three lines below the step so it expands into the feed's bottom scroll padding.
    await page
      .locator("[data-part=feed] > ol > li")
      .last()
      .evaluate((entry) => {
        entry.style.paddingBottom = "72px";
      });
    await shownWhen(page, atEnd);
    await button.press("Enter");
    await shown(row.locator("[aria-expanded=true]"));
    await shownWhen(page, atEnd, {}, { timeout: 3000 });
    await page.screenshot({ path: join(shots, "following.png") });
    await page.evaluate(growNewest);
    assert.ok(await page.evaluate(atEnd));
    await button.press("Enter");
    await shown(row.locator("[aria-expanded=false]"));
    await shownWhen(page, atEnd);
    await page.evaluate(readBack, 120);
    const toEnd = page.getByRole("button", { name: messagesOf("en")("feed.toEnd") });
    await shown(toEnd);
    await button.press("Space");
    await shown(row.locator("[aria-expanded=true]"));
    await shown(toEnd);
    assert.equal(await page.evaluate(atEnd), false);
    await page.screenshot({ path: join(shots, "reading-back.png") });
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
