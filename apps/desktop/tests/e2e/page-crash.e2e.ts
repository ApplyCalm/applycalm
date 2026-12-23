// What the app does when the page of a browser tab crashes (ARCHITECTURE §4.5 and §9): the pane says
// so with a Reload, the run that used the tab ends with that reason, and neither the crash nor the
// Reload sends a form.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts page-crash
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { appearIn } from "./appear.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { crash, endTabs, loaded, tabAgain } from "./crash-steps.ts";
import { choose, handoff, read, tabPage, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { endings, firstTurnCalls, heard, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { crashesInHost } from "./tab-host-run.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/page-crash");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";
const holding = (language: "en" | "ar", form: string) =>
  turnsIn(language, form, [
    { calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)] },
  ]);
const NAME = "Mariam";
const posted = () => forms.requests.filter(({ method }) => method === "POST").length;

/** What the pane says in the page's place, with the Reload it offers. */
const crashNotice = (page: Page, say: Say) => {
  const place = page.locator('[data-part="browser"] [data-part="page"]');
  return {
    text: place.getByText(say("browser.crashed"), { exact: true }),
    reload: place.getByRole("button", { name: say("browser.reload"), exact: true }),
    refill: place.getByText(say("browser.crashedRefill"), { exact: true }),
  };
};

/** The Reload of the browser's bar, which is there whether or not the page crashed. */
const barReload = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("browser.reload"), exact: true }).first();

async function pictures(page: Page, name: string): Promise<void> {
  for (const appearance of ["light", "dark"] as const) {
    await appearIn(page, appearance);
    await page.screenshot({ path: join(shots, `${name}-${appearance}.png`) });
  }
}

/** Gives `look` the tab's page at `form`, once it is back. */
async function inTab(userData: string, form: string, look: (tab: Page) => Promise<unknown>) {
  const { page, close } = await tabAgain(userData, form);
  try {
    await look(page);
  } finally {
    await close();
  }
}

/** Waits until the pane shows the tab again, and no word of a crash. */
const pageBack = (page: Page, say: Say) =>
  shown(crashNotice(page, say).text, { state: "detached", timeout: STEP_MS });

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a page that crashed says so, and its held form is never sent`,
    LIMIT,
    async () => {
      const form = forms.pageUrl("choice-posts-here");
      const app = await appWith(`page-crash-${language}`, language, holding(language, form));
      const say = messagesOf(language);
      const site = new URL(form).host;
      const before = posted();
      try {
        const { page, userData } = app;
        await toFill(page, say, form, "handoff");
        await shown(page.getByText(say("feed.held", { site })), { timeout: STEP_MS });
        await endTabs(page);
        const { text, reload, refill } = crashNotice(page, say);
        await shown(text, { timeout: STEP_MS });
        await shown(refill, { timeout: STEP_MS });
        await shown(page.getByText(say("feed.heldNotSent", { site })), { timeout: STEP_MS });
        await pictures(page, language);
        const asked = forms.requests.length;
        await reload.click();
        await pageBack(page, say);
        await until("page again", () => forms.requests.length > asked || undefined);
        await inTab(userData, form, async (tab) => {
          assert.equal(await tab.getByLabel("Start date").inputValue(), "");
        });
        assert.equal(posted(), before);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a run whose page crashed ends with that reason, and a later one fills`,
    LIMIT,
    async () => {
      const form = forms.pageUrl("greenhouse");
      const fills = [
        { calls: [read, type("First name *", "Mina")], waits: true },
        { calls: [read] },
        { calls: [read, type("First name *", NAME), handoff("ready_to_submit", "Read the form.")] },
      ];
      const turns = turnsIn(language, form, fills);
      const app = await appWith(`page-crash-run-${language}`, language, turns);
      const say = messagesOf(language);
      const before = posted();
      try {
        const { page, userData } = app;
        await toFill(page, say, form);
        await crash(userData, (url) => url === form);
        await untilEnded(page, "ended: tabCrashed");
        const why = page.getByText(say("run.ended.tabCrashed"), { exact: true });
        await shown(why, { timeout: STEP_MS });
        await shown(crashNotice(page, say).text, { timeout: STEP_MS });
        await why.evaluate((line) => line.scrollIntoView({ block: "center" }));
        await pictures(page, `run-${language}`);
        // A turn on the page still crashed has nothing to read, so it ends the same way.
        const retry = page.getByRole("button", { name: say("run.tryAgain") }).last();
        await retry.click();
        await until("second end", async () => {
          const ends = await endings(page);
          return ends.filter((end) => end === "ended: tabCrashed").length === 2 || undefined;
        });
        await crashNotice(page, say).reload.click();
        await pageBack(page, say);
        // The page has no field to read until it loaded.
        await inTab(userData, form, (tab) => shown(tab.getByLabel("First name")));
        await retry.click();
        await shown(page.getByText("Read the form."), { timeout: STEP_MS });
        await inTab(userData, form, async (tab) => {
          assert.equal(await tab.getByLabel("First name").inputValue(), NAME);
        });
        assert.equal(posted(), before);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a Reload as the agent of a crashed page still exits leaves its question open",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const form = forms.pageUrl("greenhouse");
    const cues = freshFolder("page-crash-answer-cues");
    const [stopAsked, stopsWhen] = [join(cues, "asked"), join(cues, "release")];
    const asks = { ...ASK_TURN, waits: true, stopAsked, stopsWhen };
    const app = await appWith(
      "page-crash-answer",
      "en",
      turnsIn("en", form, [asks, ANSWERED_TURN]),
    );
    const before = posted();
    try {
      const { page, userData } = app;
      await toFill(page, say, form, "question");
      await crash(userData, (url) => url === form);
      await until("stop of the agent", () => existsSync(stopAsked) || undefined);
      await crashNotice(page, say).reload.click();
      await pageBack(page, say);
      await inTab(userData, form, (tab) => shown(tab.getByLabel("First name")));
      writeFileSync(stopsWhen, "");
      await untilEnded(page, "ended: tabCrashed");
      const card = page.locator("article").filter({ hasText: WHY });
      await card.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
      await card.getByRole("button", { name: say("question.send") }).click();
      const filled = page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(filled, { timeout: STEP_MS });
      await inTab(userData, form, async (tab) => {
        assert.equal(await tab.locator("#question_why").inputValue(), ANSWER);
      });
      assert.equal(posted(), before);
    } finally {
      writeFileSync(stopsWhen, "");
      await app.close();
    }
  },
);

/** The app with one job's form handed over in the tab, and the page of a new job on show. */
async function withNewJob(name: string, form: string, next: readonly object[]) {
  const handed = { calls: [read, handoff("ready_to_submit", "Read the form.")] };
  const app = await appWith(name, "en", turnsIn("en", form, [handed, ...next]));
  const say = messagesOf("en");
  try {
    await toFill(app.page, say, form, "handoff");
    const first = shownId(app.page);
    await app.page.evaluate(() => {
      location.hash = "#workspace";
    });
    return { ...app, say, first };
  } catch (error) {
    await app.close();
    throw error;
  }
}

void test(
  "a job's page that crashed leaves the next job's run to open its own",
  LIMIT,
  async () => {
    const [form, other] = [forms.pageUrl("greenhouse"), forms.pageUrl("employer")];
    const turn = { calls: [read, ...firstTurnCalls(other)] };
    const { page, userData, say, close } = await withNewJob("page-crash-next", form, [turn]);
    try {
      await crash(userData, (url) => url === form);
      await send(page, say, other);
      await siteCard(page, say, other);
    } finally {
      await close();
    }
  },
);

void test("a crash that stops a run's first page on its way ends that run", LIMIT, async () => {
  // The site never answers, and both jobs are on it, so one process shows the one and loads the other.
  const [form, other] = [
    forms.pageUrl("greenhouse"),
    new URL("/never", forms.pageUrl("employer")).href,
  ];
  const turn = { calls: [read, ...firstTurnCalls(other)] };
  const { page, say, close } = await withNewJob("page-crash-way", form, [turn]);
  // A tab names its browser in its hints. The app's own look at the posting names none.
  const visits = () =>
    forms.requests.filter(({ path, hints }) => path === "/never" && hints[0] !== "").length;
  try {
    await send(page, say, other);
    await until("the job's page on its way", () => visits() > 0 || undefined);
    await endTabs(page);
    await untilEnded(page, "ended: tabCrashed");
    await shown(crashNotice(page, say).text, { timeout: STEP_MS });
    assert.equal(visits(), 1);
  } finally {
    await close();
  }
});

void test("a job's page that crashes ends no run of another job", LIMIT, async () => {
  const [form, other] = [forms.pageUrl("greenhouse"), forms.pageUrl("employer")];
  const turn = { calls: [read], waits: true };
  const opened = await withNewJob("page-crash-other", form, [turn]);
  const { page, userData, say, first, close } = opened;
  const openJob = (id: string) => page.locator(`nav a[href$='workspace/${id}']`).click();
  const reads = () => heard(userData, "ac_browser_snapshot").length;
  const before = reads();
  try {
    await send(page, say, other);
    await until("read of the new job", () => reads() > before || undefined);
    const second = shownId(page);
    // The other job's form waits in a tab of its own, beside the new job's.
    await crash(userData, (url) => url === form);
    await openJob(first);
    await shown(crashNotice(page, say).text, { timeout: STEP_MS });
    await openJob(second);
    await shown(crashNotice(page, say).text, { state: "detached", timeout: STEP_MS });
    assert.deepEqual(await endings(page), ["working"]);
    await page
      .getByRole("button", { name: say("composer.stop"), exact: true })
      .click({ timeout: STEP_MS });
    await untilEnded(page, "ended: byPerson");
  } finally {
    await close();
  }
});

void test(
  "a page that crashes just before it first shows says so, and Reload opens only what the app did",
  LIMIT,
  async () => {
    // The state the pane draws from is the tab's own, so this asks the tab, on each look.
    const each = {
      crashed: { address: "", crashed: true },
      letGo: false,
      // The crash ends the work of the job whose page was on its way, and of no other.
      stops: [true, false],
      back: { address: "the form" },
      visits: 2,
    };
    const seen = await crashesInHost(freshFolder("page-crash-first"));
    // Reload lets no form of a step go that waits in a new tab, nor opens a deleted job's address.
    const nothing = { crashed: false, visits: 1 };
    assert.deepEqual(seen, {
      system: each,
      light: each,
      deleted: { system: nothing, light: nothing },
      reloaded: {
        heldStep: { waits: true, sent: [] },
        emptied: { crashed: false, asked: [] },
      },
    });
  },
);

void test("a form sent before the crash is not sent again by a reload", LIMIT, async () => {
  const say = messagesOf("en");
  for (const [name, line] of [
    ["choice-posts-never", "feed.heldNoAnswer"],
    ["choice-posts-here", "feed.heldSent"],
  ] as const) {
    const form = forms.pageUrl(name);
    const site = new URL(form).host;
    const app = await appWith(`page-crash-sent-${name}`, "en", holding("en", form));
    const before = posted();
    try {
      const { page } = app;
      await toFill(page, say, form, "handoff");
      const answered = name === "choice-posts-here";
      await page.getByRole("button", { name: say("feed.sendIt") }).click({ timeout: STEP_MS });
      await until("form", () => posted() === before + 1 || undefined);
      if (answered) await shown(page.getByText(say(line, { site })), { timeout: STEP_MS });
      await endTabs(page);
      await shown(page.getByText(say(line, { site })), { timeout: STEP_MS });
      // Hand back stays, but no word asks for a form that may have arrived to be filled again.
      const { text, refill } = crashNotice(page, say);
      await shown(text, { timeout: STEP_MS });
      await shown(page.getByRole("button", { name: say("browser.handBack"), exact: true }));
      assert.equal(await refill.count(), 0);
      const asked = forms.requests.length;
      await barReload(page, say).click();
      await until("page again", () => forms.requests.length > asked || undefined);
      assert.equal(forms.requests.at(asked)?.method, "GET");
      assert.equal(posted(), before + 1);
    } finally {
      await app.close();
    }
  }
});

// Whether the site had not answered yet, or its answer was still being read for word of an arrival.
for (const [name, to, shows] of [
  ["before its site answered", "script=/silent", "#script=/silent"],
  ["before the page was judged", "loads=/sent/saved", "/sent/saved"],
] as const)
  void test(
    `the person's own Submit, on a page that crashed ${name}, only asks`,
    LIMIT,
    async () => {
      const say = messagesOf("en");
      const form = `${forms.pageUrl("person-sends")}#${to}`;
      const fill = [
        read,
        type("Full name", "Rana Example"),
        handoff("ready_to_submit", "Read it."),
      ];
      const turns = turnsIn("en", form, [{ calls: fill }]);
      const app = await appWith(`page-crash-own-${to.replaceAll(/\W+/g, "-")}`, "en", turns);
      const before = posted();
      try {
        const { page, userData } = app;
        await toFill(page, say, form, "handoff");
        await tabPage(app, form).getByRole("button", { name: "Submit application" }).click();
        await until("form", () => posted() === before + 1 || undefined);
        await until("page to crash", () => loaded(userData, (url) => url.endsWith(shows)));
        await crash(userData, (url) => url.endsWith(shows));
        await crashNotice(page, say).reload.click();
        await pageBack(page, say);
        const site = new URL(form).host;
        await shown(
          page.locator('[data-part="sent-form"]').getByText(say("feed.maybeSent", { site })),
          {
            timeout: STEP_MS,
          },
        );
        const [listed] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(listed?.status, "ready");
        assert.equal(posted(), before + 1);
      } finally {
        await app.close();
      }
    },
  );

void test("a press before the crash lets the page send nothing after a reload", LIMIT, async () => {
  const say = messagesOf("en");
  const form = forms.pageUrl("crash-posts");
  const userData = freshFolder("page-crash-press");
  const app = await startApp(userData, { language: "en", appearance: "light" });
  const before = posted();
  try {
    const { page } = app;
    const address = page.getByRole("textbox", { name: say("browser.address") });
    await address.fill(form);
    await address.press("Enter");
    await shown(page.getByRole("button", { name: "Orchard Lane draft" }), { timeout: STEP_MS });
    await tabPage(app, form).getByRole("heading").click();
    await crash(userData, (url) => url === form);
    await barReload(page, say).click();
    await until(
      "word that the page stayed",
      () => forms.requests.some(({ path }) => path === "/said/stayed") || undefined,
    );
    assert.equal(posted(), before);
  } finally {
    await app.close();
  }
});

void test("the app stayed in the background", neverInFront);
