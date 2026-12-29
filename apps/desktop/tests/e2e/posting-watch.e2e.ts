// The posting watch through the real app (ARCHITECTURE §6.3; PRD, Journey B step 10): when the
// person opens an application, the main process asks the job's address, with none of the tab's
// cookies, and a posting that closed before they applied stops the agent and settles the
// application. Claude chose these while the owner was away (PROGRESS, Questions 24).
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
  shownAt,
} from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import {
  askedAt,
  endings,
  firstTurnCalls,
  runsShown,
  send,
  stopNote,
  shownId,
  siteCard,
} from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { employerAsked, untilNoCheck } from "./posting-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const say = messagesOf("en");
const shots = join(import.meta.dirname, "../../dist/e2e/posting-watch");
mkdirSync(shots, { recursive: true });
const SETTINGS = { language: "en", appearance: "light" } as const;
const FORM = forms.pageUrl("greenhouse");
const NAVIGATE = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
// Each test's job has a posting of its own, so closing one leaves the others open.
const postingOf = (name: string) => `${forms.pageUrl("employer")}?posting=${name}`;

/** Leaves the open application for the list, and opens it again, as the person does. */
async function openAgain(page: Page): Promise<void> {
  const id = shownId(page);
  await page.evaluate(() => {
    location.hash = "#applications";
  });
  await shown(page.locator("main li").first(), { timeout: STEP_MS });
  await page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
}

/** Waits until the header marks the posting closed, and checks the feed ends with the closing. */
async function untilSettled(page: Page): Promise<void> {
  const header = page.locator("[data-part=agent] header");
  await shown(header.locator("[data-posting]"), { timeout: STEP_MS });
  assert.equal(await header.locator("[data-posting]").textContent(), say("posting.closed"));
  const newest = page.locator("[data-part=feed] > ol > li:last-child");
  assert.equal(await newest.getByText(say("feed.postingClosed")).count(), 1);
}

/** Reads the application the page shows until no turn of it works. */
async function untilIdle(page: Page): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const idle = async (): Promise<void> => {
    const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
    if (!view.working) return;
    if (Date.now() > deadline) throw new Error("A turn still works");
    await idle();
  };
  await idle();
}

void test(
  "a posting that closes while the fit card waits settles the application once the person opens it again",
  LIMIT,
  async () => {
    const posting = postingOf("fit");
    const turns = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, FIT_TURN];
    const app = await appWith("posting-fit", "en", turns);
    try {
      const { page } = app;
      await importCvs(page);
      await toFitCard(page, say, { link: posting, form: FORM });
      const feed = page.locator("[data-part=feed]");
      const tailor = feed.getByRole("button", { name: say("fit.tailor") });
      await shown(tailor, { timeout: STEP_MS });
      await untilIdle(page);
      const waiting = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
      forms.closePosting(posting);
      await openAgain(page);
      await untilSettled(page);
      assert.equal(
        await page.getByRole("button", { name: say("fit.tailor") }).count(),
        0,
        "the page still offers Tailor and fill",
      );
      assert.equal(
        await feed.getByRole("button", { name: say("fit.skip") }).count(),
        0,
        "the fit card still offers Skip",
      );
      assert.equal(
        await feed.getByRole("radio").count(),
        0,
        "the fit card still offers CV choices",
      );
      // The person's message is kept, and no turn starts for a settled application.
      const before = (await runsShown(page)).length;
      await page.evaluate(
        (id) => window.applycalm.sendJobMessage({ application: id, text: "Is it open again?" }),
        shownId(page),
      );
      const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
      assert.deepEqual([view.runs.length, view.working], [before, false]);
      // The status stays as the fit card left it, as the posting watch moves no status.
      assert.equal(view.application.status, waiting.application.status);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a posting that closes while the agent works stops it, and the feed ends with the closing",
  LIMIT,
  async () => {
    const posting = postingOf("working");
    const userData = freshFolder("posting-working");
    // The turn opens the job, then works until something stops it.
    const turns = [{ calls: [NAVIGATE], waits: true }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, SETTINGS);
    try {
      const { page } = app;
      await send(page, say, posting);
      const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await shown(stop, { timeout: STEP_MS });
      forms.closePosting(posting);
      await openAgain(page);
      await untilSettled(page);
      await shown(stop, { state: "detached", timeout: STEP_MS });
      assert.deepEqual(await endings(page), ["ended: postingClosed"]);
      assert.equal(await stopNote(page, say).count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test(
  "the watch's request carries none of the cookies the person's sign-in left in the tab",
  LIMIT,
  async () => {
    const posting = postingOf("signed-in");
    const userData = freshFolder("posting-cookie");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify([NAVIGATE])}\n`);
    const app = await startApp(userData, SETTINGS);
    const since = forms.requests.length;
    try {
      const { page } = app;
      const field = page.getByRole("textbox", { name: say("browser.address") });
      await field.fill(forms.pageUrl("sign-in"));
      await field.press("Enter");
      await shown(page.getByRole("button", { name: "Signed in to Orchard Lane" }), {
        timeout: STEP_MS,
      });
      await send(page, say, posting);
      await shownAt(page, /workspace\/\d+/, { timeout: STEP_MS });
      const deadline = Date.now() + STEP_MS;
      // Each look reads the application through the page, so the watch's answer has time to come.
      const asked = async (): Promise<void> => {
        await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
        const both = [
          employerAsked(forms.requests, since, "tab"),
          employerAsked(forms.requests, since, "watch"),
        ];
        if (both.every((requests) => requests.length > 0)) return;
        if (Date.now() > deadline) throw new Error("The tab or the watch never asked");
        await asked();
      };
      await asked();
      const tab = employerAsked(forms.requests, since, "tab");
      assert.ok(
        tab.every((request) => request.cookie),
        "the tab was not signed in",
      );
      assert.deepEqual(
        employerAsked(forms.requests, since, "watch").map(({ method, cookie, agent }) => ({
          method,
          cookie,
          agent,
        })),
        [{ method: "GET", cookie: false, agent: "node" }],
      );
      const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
      assert.equal(view.application.postingClosedAt, null);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a posting that closes after the person applied keeps the day in the record, and the status stays",
  LIMIT,
  async () => {
    const posting = postingOf("applied");
    const since = forms.requests.length;
    const userData = freshFolder("posting-applied");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify([NAVIGATE])}\n`);
    const app = await startApp(userData, SETTINGS);
    try {
      const { page } = app;
      await send(page, say, posting);
      await shownAt(page, /workspace\/\d+/, { timeout: STEP_MS });
      const id = shownId(page);
      await page.evaluate(
        (application) => window.applycalm.moveApplication({ application, status: "applied" }),
        id,
      );
      await untilNoCheck(page, forms.requests, id, since);
      // Opening the record asks about the posting, which now answers closed.
      forms.closePosting(posting);
      await page.evaluate((application) => {
        location.hash = `#applications/${application}`;
      }, id);
      await shown(page.getByText(say("record.postingClosed"), { exact: true }), {
        timeout: STEP_MS,
      });
      assert.equal(await page.locator("main [data-posting]").count(), 0);
      const view = await page.evaluate((application) => window.applycalm.getJob(application), id);
      assert.equal(view.application.status, "applied");
    } finally {
      await app.close();
    }
  },
);

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, the card about the form's site asks nothing more once the posting closed`,
    LIMIT,
    async () => {
      const says = messagesOf(language);
      const posting = postingOf(`site-${language}`);
      const userData = freshFolder(`posting-site-card-${language}`);
      const turns = [{ calls: firstTurnCalls(FORM) }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance });
      try {
        const { page } = app;
        await send(page, says, posting);
        await siteCard(page, says, FORM);
        await untilIdle(page);
        forms.closePosting(posting);
        await openAgain(page);
        const feed = page.locator("[data-part=feed]");
        await shown(feed.getByText(says("site.closed"), { exact: true }), { timeout: STEP_MS });
        await shown(feed.getByText(says("feed.postingClosed"), { exact: true }));
        for (const name of [says("site.confirm"), says("site.reject"), says("site.open")])
          assert.equal(await page.getByRole("button", { name, exact: true }).count(), 0, name);
        await page.screenshot({ path: join(shots, `${language}-${appearance}-closed.png`) });
      } finally {
        await app.close();
      }
    },
  );

/** Reads application `id` through the page until a turn of it works. */
async function untilWorking(page: Page, id: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const working = async (): Promise<void> => {
    if ((await page.evaluate((application) => window.applycalm.getJob(application), id)).working)
      return;
    if (Date.now() > deadline) throw new Error(`No turn of application ${id} works`);
    await working();
  };
  await working();
}

void test(
  "a settled application starts no turn, not even the look again of Not this site",
  LIMIT,
  async () => {
    const posting = postingOf("site");
    const userData = freshFolder("posting-site");
    // The first turn asks about the form's site, and every later turn works until it is stopped.
    const turns = [{ calls: firstTurnCalls(FORM) }, { calls: [NAVIGATE], waits: true }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, SETTINGS);
    try {
      const { page } = app;
      await send(page, say, posting);
      await siteCard(page, say, FORM);
      await untilIdle(page);
      forms.closePosting(posting);
      await openAgain(page);
      await untilSettled(page);
      const settled = shownId(page);
      const shownCard = { domain: new URL(FORM).hostname, asked: await askedAt(page) };
      const no = { application: settled, ...shownCard, confirmed: false };
      await page.evaluate((answer) => window.applycalm.answerSite(answer), no);
      // One application is worked on at a time. A look again the answer started would work until it
      // is stopped, and another application's turn would wait for it and never begin.
      const other = await page.evaluate(
        (link) => window.applycalm.startJob(link, { provider: "codex", model: null }),
        postingOf("other"),
      );
      assert.equal(other.kind, "started");
      await untilWorking(page, other.kind === "started" ? other.application : "");
      const view = await page.evaluate((id) => window.applycalm.getJob(id), settled);
      assert.deepEqual(
        view.runs.map((run) => run.state),
        ["ended"],
      );
      // It rests in Settled for good, so its record offers no snooze, as its row's menu does not.
      await page.evaluate((id) => {
        location.hash = `#applications/${id}`;
      }, settled);
      const record = page.locator("[data-part=record]");
      await shown(record.getByRole("button", { name: say("record.pin"), exact: true }));
      const snooze = record.getByRole("combobox", { name: say("record.snooze") });
      assert.equal(await snooze.count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
