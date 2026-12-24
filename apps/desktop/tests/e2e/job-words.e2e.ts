// The run a company and role start, through the real app, in English and in Arabic (ARCHITECTURE
// §5, steps 1 and 2): the person sends words, the fake harness's search turn names the posting on
// the local form server, and the job's first turn reads it and asks about the employer's site. A
// search that names no page, or lists none, says so, and Try again repeats it. It keeps a picture
// of each state in apps/desktop/dist/e2e/job-words for the owner.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith, FIT_TURN, fitCard, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import {
  endings,
  firstTurnCalls,
  JOB,
  runsShown,
  send,
  shownId,
  siteCard,
  toldData,
} from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "job-words");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const WORDS = {
  en: "Orchard Lane, garden planner engineer",
  ar: "أورتشارد لين، مهندس مخطط الحدائق",
};
const LATER = "It is the remote one.";
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
// A job board's result, which no turn opens.
const BOARD = "https://jobs.example.com/orchard-lane/garden-planner";
const FOUND = { calls: [], finds: [[BOARD], [LINK]], says: LINK };
const NO_PAGE = { calls: [], finds: [[BOARD]], says: "NONE" };
const READS = { calls: firstTurnCalls(FORM) };
const shownLink = `${new URL(LINK).host}${new URL(LINK).pathname}`;

/** What the person wrote, as the feed shows it. */
const personLines = (page: Page) => page.locator('[data-from="person"]').allInnerTexts();
/** The steps of each run of the application the page shows, with what each names. */
const steps = async (page: Page) =>
  (await runsShown(page)).map((run) =>
    run.events.flatMap((event) => (event.kind === "step" ? [`${event.step} ${event.detail}`] : [])),
  );

async function alignedLinks(step: Locator) {
  assert.ok(
    await step.evaluate((row) => {
      const title = row.querySelector("[role=button] > bdi")?.getBoundingClientRect();
      const link = row.querySelector("[role=link]")?.getBoundingClientRect();
      if (!title || !link) return false;
      const edge = document.dir === "rtl" ? "right" : "left";
      return Math.abs(title[edge] - link[edge]) < 1;
    }),
    "Links must line up with the step detail",
  );
}

async function checkSources(page: Page, step: Locator, language: "en" | "ar") {
  await alignedLinks(step);
  const request = { application: shownId(page), link: forms.pageUrl("account") };
  assert.equal(await page.evaluate((ask) => window.applycalm.openSearchLink(ask), request), false);
  await page.screenshot({ path: join(shots, `sources-${language}.png`) });
}

void test("closing the first result after restarting returns to No page open", LIMIT, async () => {
  const app = await appWith("source-restart", "en", [FOUND, READS]);
  const say = messagesOf("en");
  let application: string;
  try {
    await send(app.page, say, WORDS.en);
    await siteCard(app.page, say, FORM);
    application = shownId(app.page);
  } finally {
    await app.close();
  }
  const again = await startApp(app.userData, { language: "en", appearance: "light" });
  try {
    const { page } = again;
    await page.evaluate((id) => {
      location.hash = `#workspace/${id}`;
    }, application);
    await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
    const empty = page.getByText(say("browser.noPage"), { exact: true });
    await shown(empty);
    const ask = { application, link: LINK };
    assert.equal(await page.evaluate((input) => window.applycalm.openSearchLink(input), ask), true);
    const tabs = page.getByRole("list", { name: say("browser.tabs") });
    await shown(tabs.getByText("Careers at Orchard Lane"), { timeout: STEP_MS });
    const close = { name: say("browser.closeTab") };
    const items = tabs.getByRole("listitem");
    assert.ok(await items.first().getByRole("button", close).isDisabled());
    await items.nth(1).getByRole("button", close).click();
    await shown(tabs.getByRole("listitem").nth(1), { state: "hidden" });
    assert.equal(await empty.count(), 1);
    assert.ok(await page.getByRole("button", { name: say("browser.reload") }).isDisabled());
    await page.screenshot({ path: join(shots, "source-restart.png") });
  } finally {
    await again.close();
  }
});

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, opening a search result keeps the form in its own tab`,
    LIMIT,
    async () => {
      const search = { calls: [], finds: [[LINK, FORM], [LINK]], says: FORM };
      const app = await appWith(`sources-${language}`, language, [search, READS]);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, WORDS[language]);
        await siteCard(page, say, FORM);
        const tabs = page.getByRole("list", { name: say("browser.tabs") });
        const original = page
          .context()
          .browser()
          ?.contexts()
          .flatMap((ctx) => ctx.pages())
          .find((p) => p.url() === FORM);
        assert.ok(original);
        const field = original.locator("#first_name");
        await field.fill("Example");
        const worked = say("feed.worked", { duration: "" }).trim();
        const line = page.getByRole("button").filter({ hasText: worked }).first();
        if ((await line.getAttribute("aria-expanded")) !== "true") await line.click();
        const step = page.locator("[data-part=step]").filter({ hasText: say("feed.foundJob") });
        await shown(step);
        const toggle = step.getByRole("button").first();
        assert.equal(
          await toggle.count(),
          1,
          "The found step should open even when its address fits",
        );
        await toggle.press("Enter");
        const links = step.getByRole("link");
        await shown(links.first());
        assert.deepEqual(await links.allTextContents(), [LINK, FORM]);
        await checkSources(page, step, language);
        assert.equal(await tabs.getByRole("listitem").count(), 1);
        await links.first().press("Enter");
        const second = tabs.getByRole("listitem").nth(1);
        await shown(second.getByText("Careers at Orchard Lane"), { timeout: STEP_MS });
        assert.equal(await second.getByRole("button").first().getAttribute("aria-current"), "true");
        await page.screenshot({ path: join(shots, `source-tab-${language}.png`) });
        await second.getByRole("button", { name: say("browser.closeTab") }).click();
        await shown(second, { state: "hidden" });
        assert.equal(original.url(), FORM);
        assert.equal(await field.inputValue(), "Example");
        assert.equal(
          forms.requests.some((request) => request.submit),
          false,
        );
        await toggle.press("Space");
        assert.equal(await links.count(), 0);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a company and role run a search, and the page it found is read as a link is`,
    LIMIT,
    async () => {
      const app = await appWith(`job-words-${language}`, language, [FOUND, READS]);
      const say = messagesOf(language);
      try {
        const { page, userData } = app;
        const before = forms.requests.length;
        await send(page, say, ` ${WORDS[language]} `);
        await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
        await siteCard(page, say, FORM);
        await page.screenshot({ path: join(shots, `found-${language}.png`) });
        // The person's one line is their words. The link is the agent's, a step of its search.
        const lines = await personLines(page);
        assert.equal(lines.length, 1);
        assert.ok(lines[0]?.includes(WORDS[language]));
        assert.deepEqual((await steps(page))[0], [`foundJob ${shownLink}`]);
        // The job's first turn is told the app's language, which the agent writes to the person in.
        const told = toldData(userData);
        const first = { link: LINK, messages: [WORDS[language]], newMessages: [] };
        assert.deepEqual(told, [
          JSON.stringify({ words: WORDS[language] }),
          JSON.stringify({ ...first, appLanguage: language }),
        ]);
        // The search's line opens on its one step. A line the page drew while its run was live is
        // open already, and a click would fold it.
        const worked = say("feed.worked", { duration: "" }).trim();
        const line = page.getByRole("button").filter({ hasText: worked }).first();
        if ((await line.getAttribute("aria-expanded")) !== "true") await line.click();
        await shown(page.getByText(say("feed.foundJob"), { exact: true }));
        await page.screenshot({ path: join(shots, `found-open-${language}.png`) });
        // The tab opened the page the search found.
        assert.ok(forms.requests.slice(before).some((request) => request.path === "/employer"));
        assert.equal(
          forms.requests.some((request) => request.submit),
          false,
        );
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a search that names no page says so, and Try again searches the words again`,
    LIMIT,
    async () => {
      const app = await appWith(`job-words-none-${language}`, language, [NO_PAGE, FOUND, READS]);
      const say = messagesOf(language);
      try {
        const { page, userData } = app;
        await send(page, say, WORDS[language]);
        await shown(page.getByText(say("run.ended.noPage")), { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `no-page-${language}.png`) });
        assert.deepEqual(await endings(page), ["failed: noPage"]);
        // A later message is kept for the turn that reads the posting, and starts no search.
        await send(page, say, LATER);
        await shown(page.getByText(LATER, { exact: true }), { timeout: STEP_MS });
        assert.deepEqual(await endings(page), ["failed: noPage"]);
        assert.equal(toldData(userData).length, 1);
        await page.getByRole("button", { name: say("run.tryAgain") }).click();
        await siteCard(page, say, FORM);
        const search = JSON.stringify({ words: WORDS[language] });
        const messages = [WORDS[language], LATER];
        assert.deepEqual(toldData(userData), [
          search,
          search,
          JSON.stringify({ link: LINK, messages, newMessages: [LATER], appLanguage: language }),
        ]);
        assert.deepEqual(await personLines(page).then((lines) => lines.length), 2);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a search whose searches list nothing says so, and keeps no link though it answered one",
  LIMIT,
  async () => {
    const app = await appWith("job-words-no-results", "en", [{ calls: [], says: LINK }]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      const before = forms.requests.length;
      await send(page, say, WORDS.en);
      await shown(page.getByText(say("run.ended.noResults")), { timeout: STEP_MS });
      await page.screenshot({ path: join(shots, "no-results-en.png") });
      assert.deepEqual(await endings(page), ["failed: noResults"]);
      const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
      assert.equal(view.application.sourceUrl, null);
      // The tab opened nothing.
      assert.deepEqual(forms.requests.slice(before), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "with the person's own setup on, the search and the first turn run locked, and only the turn after the site is marked",
  LIMIT,
  async () => {
    const userData = freshFolder("job-words-own-setup");
    const turns = [IMPORT_TURN, FOUND, READS, FIT_TURN];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light", ownSetup: true });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, WORDS.en);
      // The first turn opens pages the person has not confirmed, so it runs locked (Question 72).
      const card = await siteCard(page, say, FORM);
      await card.getByRole("button", { name: say("site.confirm") }).click();
      await fitCard(page, say);
      const marked = (await runsShown(page)).map((run) =>
        run.events.some((event) => event.kind === "ownSetup"),
      );
      assert.deepEqual(marked, [false, false, true]);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
