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
import { drawn } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";
import { farFromStart } from "./page-facts.ts";
import { atEnd, detailFacts, growNewest, readBack } from "./thread-steps.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/live-step", import.meta.url));
mkdirSync(shots, { recursive: true });

for (const language of ["en", "ar"] as const) {
  const launch = (name: string) =>
    startApp(freshFolder(`${name}-${language}`), { language, appearance: "light" });

  void test(`in ${language}, growth near the end keeps the open label visible`, LIMIT, async () => {
    const app = await launch("near-step");
    try {
      const { page } = app;
      await setPageSize(page, { width: 960, height: 640 });
      await openScreen(page, "workspace/kestrel/fillingNamed");
      const words = messagesOf(language)("feed.filledFields");
      const row = page.locator("[data-part=step]").filter({ hasText: words });
      const button = row.getByRole("button");
      await shown(button);
      await shownWhen(page, atEnd);
      // A narrow detail can grow just past the space above a tall draft.
      const line = language === "en" ? "Another project" : "مشروع آخر";
      await page.locator("#composer").fill(Array.from({ length: 12 }, () => line).join("\n"));
      await row.locator("bdi").evaluate((detail) => {
        detail.style.maxWidth = "104px";
      });
      await drawn(page);
      await shownWhen(page, atEnd);
      const feed = await page.locator("[data-part=feed]").boundingBox();
      assert.ok(feed);
      await button.press("Enter");
      await shown(row.locator("[aria-expanded=true]"));
      await drawn(page);
      const label = await row.getByText(words, { exact: true }).boundingBox();
      const opened = await row.boundingBox();
      assert.ok(
        opened && opened.height + 16 > feed.height && opened.height + 16 <= feed.height + 40,
        JSON.stringify({ opened, feed }),
      );
      assert.ok(label && label.y >= feed.y, JSON.stringify({ label, feed }));
      await page.evaluate(growNewest);
      const after = await row.getByText(words, { exact: true }).boundingBox();
      assert.ok(after && after.y >= feed.y, JSON.stringify({ after, feed }));
    } finally {
      await app.close();
    }
  });

  void test(`in ${language}, a live step leaves space for the next heading`, LIMIT, async () => {
    const app = await launch("step-gap");
    try {
      const { page } = app;
      await setPageSize(page, { width: 960, height: 640 });
      await openScreen(page, "workspace/kestrel/fillingNamed");
      const say = messagesOf(language);
      const feed = page.locator("[data-part=feed]");
      await shown(feed);
      const height = await feed.evaluate((element) => element.clientHeight);
      const earlier = page.locator("[data-part=step]").filter({ hasText: say("feed.openedForm") });
      await earlier.getByRole("button").press("Enter");
      await shown(earlier.locator("[aria-expanded=true]"));
      await drawn(page);
      const followingHeight = await feed.evaluate((element) => element.clientHeight);
      await page.evaluate(growNewest);
      const row = page.locator("[data-part=step]").filter({ hasText: say("feed.filledFields") });
      const button = row.getByRole("button");
      await button.focus();
      await button.evaluate((element) => element.scrollIntoView({ block: "end" }));
      const end = page.getByRole("button", { name: say("feed.toEnd") });
      await shown(end);
      await button.press("Enter");
      await shown(row.locator("[aria-expanded=true]"));
      await drawn(page);
      const box = await row.boundingBox();
      const pill = await end.boundingBox();
      assert.ok(box && pill);
      assert.ok(pill.y - box.y - box.height >= 56, JSON.stringify({ box, pill }));
      assert.equal(followingHeight, height);
    } finally {
      await app.close();
    }
  });

  void test(
    `in ${language}, opening a tall step keeps its label visible above a long draft`,
    LIMIT,
    async () => {
      const app = await launch("tall-step");
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await openScreen(page, "workspace/kestrel/fillingNamed");
        const line = language === "en" ? "Another project" : "مشروع آخر";
        await page.locator("#composer").fill(Array.from({ length: 12 }, () => line).join("\n"));
        const words = messagesOf(language)("feed.filledFields");
        const step = page.locator("[data-part=step]").filter({ hasText: words });
        await shown(step);
        await drawn(page);
        await shownWhen(page, atEnd);
        await step.getByRole("button").press("Space");
        await shown(step.locator("[aria-expanded=true]"));
        await drawn(page);
        await page.screenshot({ path: join(shots, `${language}-tall.png`) });
        const label = await step.getByText(words, { exact: true }).boundingBox();
        const feed = await page.locator("[data-part=feed]").boundingBox();
        assert.ok(label && feed);
        assert.ok(
          label.y >= feed.y && label.y + label.height <= feed.y + feed.height,
          JSON.stringify({ label, feed }),
        );
        const form = messagesOf(language)("feed.openedForm");
        const earlier = page.locator("[data-part=step]").filter({ hasText: form });
        const title = earlier.getByText(form, { exact: true });
        await shown(title);
        const before = await title.boundingBox();
        assert.ok(before && before.y >= feed.y);
        await title.click();
        await shown(earlier.locator("[aria-expanded=true]"));
        await drawn(page);
        await page.screenshot({ path: join(shots, `${language}-earlier.png`) });
        const after = await title.boundingBox();
        assert.ok(after && after.y >= feed.y, JSON.stringify({ before, after, feed }));
        await page.evaluate(growNewest);
        assert.deepEqual(await title.boundingBox(), after);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, opening a step interrupts Scroll to end and reveals the next heading`,
    LIMIT,
    async () => {
      const app = await launch("moving-step");
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await openScreen(page, "workspace/fernbrook");
        const run = page.locator("[data-part=run]").nth(3);
        await run.locator(":scope > button").click();
        const step = run.getByRole("button", { name: say("feed.usedSaved") });
        await shown(step);
        await step.focus();
        await step.evaluate((button) => button.scrollIntoView({ block: "center" }));
        const end = page.getByRole("button", { name: say("feed.toEnd") });
        await shown(end);
        await drawn(page);
        const distance = await end.evaluate(async (button) => {
          const feed = document.querySelector("[data-part=feed]");
          const target = document.activeElement;
          if (!feed || !(button instanceof HTMLElement) || !(target instanceof HTMLElement))
            throw new Error("Expected a focused step and Scroll to end");
          const moved = new Promise((resolve) =>
            feed.addEventListener("scroll", resolve, { once: true }),
          );
          button.click();
          await moved;
          const back = feed.scrollHeight - feed.clientHeight - feed.scrollTop;
          target.click();
          return back;
        });
        assert.ok(distance > 40);
        await shown(run.locator("[data-part=step] [aria-expanded=true]"));
        await drawn(page);
        const feed = await page.locator("[data-part=feed]").boundingBox();
        const opened = await step.boundingBox();
        const title = await page
          .getByRole("heading", { name: say("question.title") })
          .boundingBox();
        assert.ok(feed && opened && title);
        assert.ok(
          opened.y >= feed.y && title.y + title.height <= feed.y + feed.height,
          JSON.stringify({ feed, opened, title }),
        );
        await page.evaluate(growNewest);
        assert.deepEqual(await step.boundingBox(), opened);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, reading a saved answer step leaves the next question heading clear`,
    LIMIT,
    async () => {
      const app = await launch("saved-step");
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await openScreen(page, "workspace/fernbrook");
        const run = page.locator("[data-part=run]").nth(3);
        await run.locator(":scope > button").click();
        const step = run.getByRole("button", { name: say("feed.usedSaved") });
        await shown(step);
        await step.focus();
        await step.evaluate((button) => button.scrollIntoView({ block: "end" }));
        const end = page.getByRole("button", { name: say("feed.toEnd") });
        await shown(end);
        await step.press("Enter");
        await shown(run.locator("[data-part=step] [aria-expanded=true]"));
        await drawn(page);
        const title = page.getByRole("heading", { name: say("question.title") });
        await shown(title);
        await page.screenshot({ path: join(shots, `${language}-saved.png`) });
        const heading = await title.boundingBox();
        const pill = await end.boundingBox();
        const feed = await page.locator("[data-part=feed]").boundingBox();
        const opened = await step.boundingBox();
        assert.ok(heading && pill && feed && opened);
        assert.ok(opened.y >= feed.y);
        assert.ok(
          heading.y + heading.height <= Math.min(pill.y, feed.y + feed.height),
          JSON.stringify({ heading, pill, feed }),
        );
        const under = await end.evaluate((button) => {
          const box = button.getBoundingClientRect();
          return document
            .elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2)
            .some((element) => element.closest("[data-part=feed] > ol"));
        });
        assert.equal(under, false, "Question text should stay clear of Scroll to end");
        // A click near the bottom must still reach the open step when focus returns from the draft.
        await page.locator("#composer").focus();
        const label = step.getByText(say("feed.usedSaved"), { exact: true });
        await label.evaluate((element) => {
          const panel = element.closest("[data-part=feed]");
          if (!panel) throw new Error("Expected the Activity feed");
          panel.scrollTop +=
            element.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom + 4;
        });
        await drawn(page);
        const target = await label.boundingBox();
        assert.ok(target);
        await page.mouse.click(
          language === "en" ? target.x + 8 : target.x + target.width - 8,
          target.y + target.height / 2,
        );
        await drawn(page);
        assert.equal(await step.getAttribute("aria-expanded"), "false");
      } finally {
        await app.close();
      }
    },
  );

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
