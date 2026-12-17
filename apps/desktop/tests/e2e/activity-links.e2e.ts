import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, shownWhen, watchFront } from "./app.ts";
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

for (const language of ["en", "ar"] as const) {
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
      await page.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
      await shownWhen(page, () => location.hash.endsWith("workspace/new"));
      const opened = await page.evaluate((ask) => window.applycalm.openSearchLink(ask), previous);
      assert.equal(opened, false);
      assert.equal((await page.evaluate(() => window.applycalm.getTabState()))?.tabs.length, 1);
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
      assert.ok(await page.evaluate((ask) => window.applycalm.openSearchLink(ask), request));
      await page.evaluate(() => {
        location.hash = "#settings/general";
      });
      const settings = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
      await shown(settings.locator("[data-section=general]"));
      assert.equal((await page.evaluate(() => window.applycalm.getTabState()))?.tabs.length, 2);
      await page.reload();
      await shown(settings.locator("[data-section=general]"));
      assert.equal((await page.evaluate(() => window.applycalm.getTabState()))?.tabs.length, 1);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
