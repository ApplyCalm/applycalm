// The ends of the web search for pages with jobs, in the real app (ARCHITECTURE §6.6): each says why
// and leads on. The AI and its search are a scripted stand-in (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-pages-ends
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { listCard, listedTurn, scriptTurns, SITE } from "./find-jobs-steps.ts";
import { at, button, forms, main, pageRow, searchTurn } from "./find-pages-steps.ts";
import { tabPage, tabsAt } from "./fill-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { opens } from "./profile-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/find-pages");
mkdirSync(shots, { recursive: true });

interface Way {
  readonly page: Page;
  readonly say: Say;
  readonly picture: (name: string) => Promise<unknown>;
}

/** With an AI that can't search, each press that would search is off, with the reason and the menu. */
async function withNoSearch({ page, say, picture }: Way) {
  await page.evaluate(() => window.applycalm.changeSettings({ cliModel: "grok/sample" }));
  await page.goto("applycalm://app/index.html#find");
  // The setting changed from outside the app's own controls, which it reads as it opens.
  await page.reload();
  const cannot = main(page).getByText(say("findPages.note.cannot", { name: "Grok Build" }));
  await shown(cannot);
  // With nothing written it would be off all the same.
  await main(page)
    .getByRole("textbox", { name: say("findJobs.ask") })
    .fill("Map makers");
  assert.ok(await button(page, say("findJobs.next")).isDisabled());
  await picture("cannot-start");
  await main(page)
    .getByRole("link", { name: /Map makers, Leeds/u })
    .click();
  await shown(main(page).getByText(say("findPages.end.stopped"), { exact: true }), {
    timeout: STEP_MS,
  });
  assert.ok(await button(page, say("findPages.again")).isDisabled());
  await shown(cannot);
  await shown(main(page).locator("[data-part=agent-picker]"));
  await picture("cannot");
}

void test(
  "a search that gives nothing leads on: other words, a site, an AI that can",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("find-pages-ends");
    const limitAt = { said: "You've hit your usage limit. Try again later." };
    scriptTurns(userData, [
      searchTurn("en", { says: "[]" }),
      { calls: [], limitAt },
      { calls: [], waits: true },
    ]);
    const settings = { language: "en", appearance: "dark" } as const;
    const app = await startApp(userData, settings, { siteHere: SITE });
    const { page } = app;
    const picture = (name: string) => attachmentShot(page, join(shots, `en-dark-${name}.png`));
    const says = (words: Parameters<Say>[0]) =>
      shown(main(page).getByText(say(words), { exact: true }), { timeout: STEP_MS });
    try {
      await setPageSize(page, { width: 1280, height: 760 });
      await page.goto("applycalm://app/index.html#find");
      await main(page)
        .getByRole("textbox", { name: say("findJobs.ask") })
        .fill("Map makers");
      await button(page, say("findJobs.next")).click();
      await says("findPages.end.noPagesTitle");
      await picture("no-pages");
      await setPageSize(page, { width: 900, height: 760 });
      await picture("no-pages-narrow");
      await setPageSize(page, { width: 1280, height: 760 });
      await button(page, say("findPages.change")).click();
      const field = main(page).getByRole("textbox", { name: say("findJobs.ask") });
      assert.equal(await field.inputValue(), "Map makers");
      await field.fill("Map makers\nLeeds");
      await picture("change-words");
      await button(page, say("findPages.again")).click();
      await says("findPages.end.limit");
      await shown(main(page).getByRole("heading", { name: "Map makers, Leeds" }));
      await picture("limit");
      await button(page, say("findPages.again")).click();
      await button(page, say("findJobs.look.stop")).click();
      await says("findPages.end.stopped");
      await picture("stopped");
      await button(page, say("findJobs.siteOpen")).click();
      await says("findJobs.state.newTitle");
      const address = page.getByRole("textbox", { name: say("browser.address") });
      assert.ok(await address.evaluate((input) => input === document.activeElement));
      // The other ways stay under the steps.
      await shown(button(page, say("findPages.again")));
      await shown(button(page, say("findPages.change")));
      await picture("steps");
      await withNoSearch({ page, say, picture });
      // Nothing ran for it.
      assert.equal(toldTasks(userData).length, 3);
    } finally {
      await app.close();
    }
  },
);

/** Reads a page with no job in it, which says so. Its site changes its address while the card waits. */
async function readsNone(
  app: RunningApp,
  say: Say,
  empty: { address: string; title: string },
  userData: string,
) {
  const { page } = app;
  await pageRow(page, empty.title)
    .getByRole("button", { name: new RegExp(`^${say("findPages.look")}`, "u") })
    .click();
  const yes = listCard(page).getByRole("button", { name: say("findJobs.site.yes") });
  await shown(yes, { timeout: STEP_MS });
  // The site notes something in the address of the page that stays, and the card stays with it.
  const noted = `${empty.address}?view=all`;
  await tabPage(app, empty.address).evaluate((url) => history.replaceState({}, "", url), noted);
  await shown(page.locator(`[data-part=browser] input[value="${noted}"]`), {
    timeout: STEP_MS,
  });
  assert.ok(await page.evaluate(() => window.applycalm.holdsLookPage({ search: "1", page: "2" })));
  await yes.click();
  await shown(main(page).getByText(say("findJobs.state.noListTitle")), { timeout: STEP_MS });
  await shown(main(page).getByText(say("findPages.readNone")));
  await attachmentShot(page, join(shots, "en-light-no-jobs.png"));
  // Read again shows the tab it stands in, and opens no other.
  await main(page)
    .getByRole("button", { name: new RegExp(`^${say("findPages.lookAgain")}`, "u") })
    .click();
  await until("the second read", () => (toldTasks(userData).length === 3 ? true : undefined));
  assert.deepEqual([tabsAt(page, noted), tabsAt(page, empty.address)], [1, 0]);
}

/** Try again asks for the page that did not open once more, and never for the list on show. */
async function triesSame(page: Page, say: Say, title: string) {
  const closed = page.getByRole("alert").filter({ hasText: say("findPages.notOpened") });
  await pageRow(page, title)
    .getByRole("button", { name: new RegExp(`^${say("findPages.look")}`, "u") })
    .click();
  await shown(closed, { timeout: STEP_MS });
  // The alert of the first try goes as the second one begins, so the next one is of that.
  await closed.evaluate((alert) => alert.setAttribute("data-try", "first"));
  await page
    .locator("[data-part=find-here-trouble]")
    .getByRole("button", { name: say("findJobs.tryAgain") })
    .click();
  await shown(closed.and(page.locator(":not([data-try])")), { timeout: STEP_MS });
}

void test(
  "a page the person leaves while it opens is not read, and Stop ends one",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("find-pages-left");
    // This page never ends loading, so what the person does meets it on its way.
    const slow = { address: at("slow"), title: "Slow board", why: "" };
    const empty = { address: at("jobs-drawn"), title: "Careers at Orchard Lane", why: "" };
    const gone = { address: "http://gone.example/jobs", title: "Closed board", why: "" };
    const says = `I found three: ${JSON.stringify([slow, empty, gone])}`;
    scriptTurns(userData, [
      { calls: [], finds: [[slow.address, empty.address, gone.address]], says },
      listedTurn([], []),
      listedTurn([], []),
    ]);
    const settings = { language: "en", appearance: "light" } as const;
    const app = await startApp(userData, settings, { siteHere: SITE });
    const { page } = app;
    const look = pageRow(page, slow.title).getByRole("button", {
      name: say("findPages.lookAt", { title: `\u2068${slow.title}\u2069` }),
    });
    const unread = async () => {
      await shown(look.and(page.locator(":enabled")), { timeout: STEP_MS });
      await shown(pageRow(page, slow.title).getByText(say("findPages.unread")));
      assert.equal(await listCard(page).count(), 0);
      assert.equal(toldTasks(userData).length, 1);
    };
    try {
      await setPageSize(page, { width: 1280, height: 760 });
      await page.goto("applycalm://app/index.html#find");
      await main(page)
        .getByRole("textbox", { name: say("findJobs.ask") })
        .fill("Gardeners");
      await button(page, say("findJobs.next")).click();
      await shown(look, { timeout: STEP_MS });
      await look.click();
      // Its address stands in the bar once it opens, long before it could end loading.
      await shown(page.locator(`[data-part=browser] input[value="${slow.address}"]`), {
        timeout: STEP_MS,
      });
      // A list the person goes to on the same site is theirs, and no listed page.
      await opens(page, say, at("jobs-en"));
      await unread();
      await shown(page.getByRole("alert").filter({ hasText: say("findPages.away") }));
      await triesSame(page, say, gone.title);
      await unread();
      await look.click();
      const row = pageRow(page, slow.title);
      await shown(row.getByText(say("findPages.opening")));
      await attachmentShot(page, join(shots, "en-light-opening.png"));
      await row.getByRole("button", { name: say("findJobs.start.cancel") }).click();
      await unread();
      await readsNone(app, say, empty, userData);
      await shown(look);
    } finally {
      await app.close();
    }
  },
);

void test(
  "an AI's question makes way for the words once nothing is looked for",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("find-pages-asks");
    scriptTurns(userData, [
      { calls: [], unconfirmedProvider: "https://llm.example.com/v1" },
      searchTurn("en"),
    ]);
    const settings = { language: "en", appearance: "light" } as const;
    const app = await startApp(userData, settings, { siteHere: SITE });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 760 });
      await page.goto("applycalm://app/index.html#find");
      await main(page)
        .getByRole("textbox", { name: say("findJobs.ask") })
        .fill("Gardeners");
      await button(page, say("findJobs.next")).click();
      const question = main(page).getByText(say("findPages.end.provider"));
      await shown(question, { timeout: STEP_MS });
      await button(page, say("findJobs.remove", { name: "Gardeners" })).click();
      await shown(main(page).getByText(say("findPages.allOff")), { timeout: STEP_MS });
      assert.equal(await question.count(), 0);
      await attachmentShot(page, join(shots, "en-light-asks-nothing.png"));
      await button(page, say("findPages.change")).click();
      await main(page)
        .getByRole("textbox", { name: say("findJobs.ask") })
        .fill("Gardeners in Leeds");
      await button(page, say("findPages.again")).click();
      await shown(main(page).locator("[data-part=found-page]").first(), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

after(() => {
  neverInFront();
});
