import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, shownWhen, watchFront } from "./app.ts";
import { tabsAt } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { drawn } from "./find-steps.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { atEnd, pressToEnd, readBack } from "./thread-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = fileURLToPath(new URL("../../dist/e2e/activity-links", import.meta.url));
mkdirSync(shots, { recursive: true });
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const search = { calls: [], finds: [[link, form]], says: link };
const reads = { calls: firstTurnCalls(form) };

async function reopenStep(row: Locator, toggle = row.getByRole("button")) {
  const lastResult = row.getByRole("link").last();
  await toggle.press("Enter");
  await shown(lastResult, { state: "hidden" });
  assert.equal(await row.getByRole("alert").count(), 0);
  await toggle.press("Enter");
  await shown(lastResult);
}

async function checkReopenedNotice(
  row: Locator,
  heading: Locator,
  language: string,
  message: string,
) {
  const notice = row.getByRole("alert");
  const page = row.page();
  await page.screenshot({ path: join(shots, `refusal-${language}.png`) });
  assert.deepEqual(await notice.allTextContents(), [message]);
  await reopenStep(row);
  await page.screenshot({ path: join(shots, `reopened-${language}.png`) });
  assert.deepEqual(await notice.allTextContents(), [message]);
  await reopenStep(row, heading);
  await page.screenshot({ path: join(shots, `reopened-run-${language}.png`) });
  assert.deepEqual(await notice.allTextContents(), [message]);
}

async function foldBeforeReply(row: Locator, heading: Locator, message: string) {
  const result = row.getByRole("link").last();
  // Fold in the same turn as the click, before the main process can answer.
  await result.evaluate((button) => {
    const toggle = button.closest("[data-part=run]")?.querySelector(":scope > button");
    if (!(button instanceof HTMLButtonElement && toggle instanceof HTMLButtonElement))
      throw new Error("Missing result or run heading");
    button.click();
    toggle.click();
  });
  await shown(result, { state: "hidden" });
  // The links can disappear before the reply arrives. Wait for the notice inside the fold.
  await shown(row.getByRole("alert", { includeHidden: true }), { state: "attached" });
  assert.equal(await row.getByRole("alert").count(), 0);
  await heading.press("Enter");
  await shown(result);
  const notice = row.getByRole("alert");
  await shown(notice);
  assert.deepEqual(await notice.allTextContents(), [message]);
}

async function checkTabPosition(tabs: Locator) {
  const page = tabs.page();
  const close = tabs.nth(1).getByRole("button").last();
  await close.scrollIntoViewIfNeeded();
  await close.hover();
  assert.ok(await page.evaluate((url) => window.applycalm.openPage(url), link));
  await shown(tabs.last().getByText("Careers at Orchard Lane"));
  await drawn(page);
  assert.ok(
    await close.evaluate((button) => button.matches(":hover")),
    "Close moved under the pointer",
  );
}

async function checkTabFocus(tab: Locator) {
  const page = tab.page();
  const buttons = tab.getByRole("button");
  await buttons.first().focus();
  await page.keyboard.press("Tab");
  const close = buttons.last();
  assert.ok(await close.evaluate((button) => button.matches(":focus-visible")));
  await setPageSize(page, { width: 960, height: 640 });
  await drawn(page);
  await shown(close);
  const visible = await close.evaluate((button) => {
    const strip = button.closest("ul")?.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    return strip && box.left >= strip.left && box.right <= strip.right;
  });
  await page.keyboard.press("Shift+Tab");
  const outlineFits = await buttons.first().evaluate((button) => {
    const style = getComputedStyle(button);
    const width = Number.parseFloat(style.outlineWidth);
    const edge = width + Number.parseFloat(style.outlineOffset);
    const strip = button.closest("ul")?.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    return strip && width > 0 && box.top - edge >= strip.top && box.bottom + edge <= strip.bottom;
  });
  assert.deepEqual({ visible, outlineFits }, { visible: true, outlineFits: true });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the last tab opening leaves the next result’s refusal visible`,
    LIMIT,
    async () => {
      const app = await appWith(`last-tab-${language}`, language, [search, reads]);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, "Orchard Lane, garden planner");
        await siteCard(page, say, form);
        const request = { application: shownId(page), link: form };
        // Leave one of the ten tabs free. Its first page waits for the inherited colour.
        for (let i = 0; i < 8; i += 1)
          assert.ok(await page.evaluate((ask) => window.applycalm.openSearchLink(ask), request));
        await page.evaluate(async () => {
          await window.applycalm.showTab(0);
          await window.applycalm.setTabLook("dark");
        });
        const worked = say("feed.worked", { duration: "" }).trim();
        const line = page.getByRole("button").filter({ hasText: worked }).first();
        if ((await line.getAttribute("aria-expanded")) !== "true") await line.click();
        const row = page.locator("[data-part=step]").filter({ hasText: say("feed.foundJob") });
        await row.getByRole("button").press("Enter");
        const results = row.getByRole("link");
        await shown(results.last());
        assert.deepEqual(await results.allTextContents(), [link, form]);
        // Start both opens in the same turn, before the new renderer can finish starting.
        await results.evaluateAll((links) => {
          for (const item of links) if (item instanceof HTMLButtonElement) item.click();
        });
        const tabs = page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");
        const last = tabs.nth(9);
        await shown(last.getByText("Careers at Orchard Lane"));
        assert.equal(await tabs.count(), 10);
        assert.ok(
          await last.evaluate((tab) => {
            const strip = tab.parentElement?.getBoundingClientRect();
            const box = tab.getBoundingClientRect();
            return strip && box.left >= strip.left && box.right <= strip.right;
          }),
          "The last tab and its Close button must be in view",
        );
        const notice = row.getByRole("alert");
        await checkReopenedNotice(row, line, language, say("feed.sourceFailed"));
        await last.getByRole("button", { name: say("browser.closeTab") }).click();
        await shown(last, { state: "hidden" });
        await results.last().press("Enter");
        await shown(last.getByText("Job Application for Support Engineer at Orchard Lane"));
        assert.equal(await notice.count(), 0);
        await reopenStep(row);
        assert.equal(await notice.count(), 0);
        await reopenStep(row, line);
        assert.equal(await notice.count(), 0);
        await foldBeforeReply(row, line, say("feed.sourceFailed"));
        await checkTabPosition(tabs);
        await checkTabFocus(tabs.nth(1));
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, opening a step while reading back reveals its links`,
    LIMIT,
    async () => {
      const app = await appWith(`step-links-${language}`, language, [search, reads]);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, "Orchard Lane, garden planner. ".repeat(40));
        await siteCard(page, say, form);
        await page.getByRole("button", { name: say("feed.showFull") }).click();
        const worked = say("feed.worked", { duration: "" }).trim();
        const line = page.getByRole("button").filter({ hasText: worked }).first();
        if ((await line.getAttribute("aria-expanded")) !== "true") await line.click();
        const row = page.locator("[data-part=step]").filter({ hasText: say("feed.foundJob") });
        const toggle = row.getByRole("button");
        await shown(toggle);
        await toggle.focus();
        await toggle.evaluate((element) => element.scrollIntoView({ block: "end" }));
        const end = page.getByRole("button", { name: say("feed.toEnd") });
        await shown(end);
        await toggle.press("Enter");
        const last = row.getByRole("link").last();
        await shown(last);
        await page.screenshot({ path: join(shots, `open-${language}.png`) });
        assert.ok(
          await last.evaluate((element) => {
            const feed = element.closest("[data-part=feed]");
            return (
              feed && element.getBoundingClientRect().bottom <= feed.getBoundingClientRect().bottom
            );
          }),
          "The last link should be visible after opening the step",
        );
        const next = page.locator("[data-part=run] > button").nth(1);
        await shown(next);
        const heading = await next.boundingBox();
        const pill = await end.boundingBox();
        assert.ok(heading && pill);
        assert.ok(
          heading.y + heading.height <= pill.y,
          `Scroll to end should leave the next heading clear: ${JSON.stringify({ heading, pill })}`,
        );
        const feed = await page.locator("[data-part=feed]").boundingBox();
        assert.ok(feed);
        assert.ok(heading.y + heading.height <= feed.y + feed.height);
        assert.ok(feed.y + feed.height <= pill.y, "Later activity must not run under the button");
        await last.press("Enter");
        const tabs = page.getByRole("list", { name: say("browser.tabs") });
        await shown(tabs.getByRole("listitem").nth(1));
        assert.equal((await page.evaluate(() => window.applycalm.getTabState()))?.shown, 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test("Scroll to end moves smoothly with search links open", LIMIT, async () => {
  const app = await appWith("links-scroll", "en", [search, reads]);
  const say = messagesOf("en");
  try {
    const { page } = app;
    await send(page, say, "Orchard Lane, garden planner. ".repeat(40));
    await siteCard(page, say, form);
    await page.getByRole("button", { name: say("feed.showFull") }).click();
    await page.locator("[data-part=run] > button").first().click();
    const row = page.locator("[data-part=step]").filter({ hasText: say("feed.foundJob") });
    await row.getByRole("button").click();
    await shown(row.getByRole("link").last());
    await page.evaluate(readBack, 300);
    const toEnd = say("feed.toEnd");
    await shown(page.getByRole("button", { name: toEnd }));
    await drawn(page);
    const remaining = await page.evaluate(pressToEnd, { toEnd, grow: false });
    assert.ok(remaining > 0, "Opening search results must not cancel smooth scrolling");
    await shownWhen(page, atEnd);
  } finally {
    await app.close();
  }
});

void test("open search links leave a reopened live heading in view", LIMIT, async () => {
  const working = { calls: reads.calls.slice(0, 3), waits: true };
  const app = await appWith("links-heading", "en", [search, working]);
  const say = messagesOf("en");
  try {
    const { page } = app;
    await send(page, say, "Orchard Lane, garden planner. ".repeat(40));
    await shown(page.getByRole("heading", { name: JOB.role }));
    await page.getByRole("button", { name: say("feed.showFull") }).click();
    const headings = page.locator("[data-part=run] > button");
    await headings.first().click();
    const row = page.locator("[data-part=step]").filter({ hasText: say("feed.foundJob") });
    await row.getByRole("button").click();
    await shown(row.getByRole("link").last());
    const live = headings.last();
    await live.click();
    await page.locator("[data-part=feed]").evaluate((element) => {
      const list = element.firstElementChild;
      if (!list) throw new Error("Expected activity entries");
      element.scrollTop = Math.floor(
        list.getBoundingClientRect().height - element.getBoundingClientRect().height,
      );
    });
    await shownWhen(page, atEnd);
    await live.press("Enter");
    await drawn(page);
    const box = await live.boundingBox();
    const feed = await page.locator("[data-part=feed]").boundingBox();
    assert.ok(box && feed);
    assert.ok(box.y + box.height <= feed.y + feed.height, "The live heading must stay visible");
  } finally {
    await app.close();
  }
});

void test(
  "a result request from the previous application cannot open a tab here",
  LIMIT,
  async () => {
    const app = await appWith("links-left", "en", [search, reads]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, "Orchard Lane, garden planner");
      await siteCard(page, say, form);
      const previous = { application: shownId(page), link };
      const before = tabsAt(page, link);
      await page.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
      await shownWhen(page, () => location.hash.endsWith("workspace/new"));
      const opened = await page.evaluate((ask) => window.applycalm.openSearchLink(ask), previous);
      assert.equal(opened, false);
      // The new application has no page yet, and the previous one got no other.
      assert.equal(await page.evaluate(() => window.applycalm.getTabState()), undefined);
      assert.equal(tabsAt(page, link), before);
    } finally {
      await app.close();
    }
  },
);

void test("Settings keeps a result and its popup, leaving closes both", LIMIT, async () => {
  const source = forms.pageUrl("popups");
  const app = await appWith("links-leave", "en", [{ ...search, finds: [[source, link]] }, reads]);
  const say = messagesOf("en");
  try {
    const { page } = app;
    await send(page, say, "Orchard Lane, garden planner");
    await siteCard(page, say, form);
    const request = { application: shownId(page), link: source };
    assert.ok(await page.evaluate((ask) => window.applycalm.openSearchLink(ask), request));
    const tabs = page.getByRole("list", { name: say("browser.tabs") });
    await shown(tabs.getByText("Orchard Lane links"));
    const result = page
      .context()
      .browser()
      ?.contexts()
      .flatMap((ctx) => ctx.pages())
      .find((p) => p.url() === source);
    assert.ok(result);
    const opened = result.waitForEvent("popup");
    await result.getByText("The job in a new tab").click();
    const popup = await opened;
    await shown(tabs.getByRole("listitem").nth(2));
    await page.evaluate(() => {
      location.hash = "#settings/general";
    });
    const dialog = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
    await shown(dialog.locator("[data-section=general]"));
    await dialog.getByRole("button", { name: say("settings.close") }).click();
    await shown(tabs.getByRole("listitem").nth(2));
    assert.ok(!result.isClosed() && !popup.isClosed());
    const closed = Promise.all([result.waitForEvent("close"), popup.waitForEvent("close")]);
    await page.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
    await shownWhen(page, () => location.hash.endsWith("workspace/new"));
    await closed;
    await shown(tabs.getByRole("listitem").first());
    assert.equal(await tabs.getByRole("listitem").count(), 1);
    assert.ok(result.isClosed() && popup.isClosed());
  } finally {
    await app.close();
  }
});

void test(
  "a full page navigation to another application closes its predecessor's results",
  LIMIT,
  async () => {
    const source = forms.pageUrl("popups");
    const app = await appWith("links-reload", "en", [
      { ...search, finds: [[source, link]] },
      reads,
    ]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, "Orchard Lane, garden planner");
      await siteCard(page, say, form);
      const request = { application: shownId(page), link: source };
      assert.ok(await page.evaluate((ask) => window.applycalm.openSearchLink(ask), request));
      const tabs = page.getByRole("list", { name: say("browser.tabs") });
      await shown(tabs.getByText("Orchard Lane links"));
      await page.goto("applycalm://app/index.html?reload=1#workspace/new");
      await shown(tabs.getByRole("listitem").first());
      assert.equal(await tabs.getByRole("listitem").count(), 1);
      assert.equal(await tabs.getByText("Orchard Lane links").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test(
  "reloading Settings loses the job behind it and closes its result tabs",
  LIMIT,
  async () => {
    const app = await appWith("links-settings-reload", "en", [search, reads]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, "Orchard Lane, garden planner");
      await siteCard(page, say, form);
      const request = { application: shownId(page), link };
      const before = tabsAt(page, link);
      assert.ok(await page.evaluate((ask) => window.applycalm.openSearchLink(ask), request));
      await page.evaluate(() => {
        location.hash = "#settings/general";
      });
      const settings = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
      await shown(settings.locator("[data-section=general]"));
      assert.equal((await page.evaluate(() => window.applycalm.getTabState()))?.tabs.length, 2);
      await page.reload();
      await shown(settings.locator("[data-section=general]"));
      assert.equal(await page.evaluate(() => window.applycalm.getTabState()), undefined);
      assert.equal(tabsAt(page, link), before);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
