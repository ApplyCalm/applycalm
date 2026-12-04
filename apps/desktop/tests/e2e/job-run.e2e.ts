// The run a job link starts, through the real app, in English and in Arabic (ARCHITECTURE §5): the
// person sends the link, the fake harness opens and reads the job on the local form server, keeps
// it and asks about the employer's site, and the person answers on the card. "Not this site" sends
// the agent to look again, and "This is the employer's site" confirms the host it asked about.
// After the yes, a person with no CV is told so; fit-card.e2e.ts follows a person with CVs.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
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
} from "./app.ts";
import { click } from "./fill-steps.ts";
import {
  endings,
  firstTurnCalls,
  heard,
  JOB,
  runsShown,
  send,
  shownId,
  siteCard,
} from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const CALLS = firstTurnCalls(FORM);

/** The hosts the person confirmed for the application the page shows, read from the workspace. */
const answers = async (page: Page) =>
  (await runsShown(page))
    .flatMap((run) => run.events)
    .filter((event) => event.kind === "siteAnswer");

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a job link runs to the site card, and the person's answers reach it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`job-run-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(CALLS)}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
        await shown(page.getByText(LINK, { exact: true }));
        await (
          await siteCard(page, say, FORM)
        )
          .getByRole("button", { name: say("site.reject") })
          .click();
        await shown(page.getByText(say("site.refused"), { exact: true }), { timeout: STEP_MS });
        // The agent looks again, and the fake asks about the same site, which the person confirms.
        const again = await siteCard(page, say, FORM);
        await again.getByRole("button", { name: say("site.confirm") }).click();
        await shown(page.getByText(say("site.confirmed"), { exact: true }), { timeout: STEP_MS });
        // The person has no CV, so no fit turn runs, and the feed says so.
        await shown(page.getByText(say("run.ended.noCv")), { timeout: STEP_MS });
        assert.deepEqual(
          (await answers(page)).map((event) => event.kind === "siteAnswer" && event.confirmed),
          [false, true],
        );
        // The tab opened the job link, and nothing was ever sent to the form.
        assert.ok(
          forms.requests.some(
            (request) => request.path === "/employer" && request.agent.includes("Electron/"),
          ),
        );
        assert.equal(
          forms.requests.some((request) => request.submit),
          false,
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a link on LinkedIn starts no run, and the card asks for the company and role",
  LIMIT,
  async () => {
    const userData = freshFolder("job-run-restricted");
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      await send(app.page, say, "https://www.linkedin.com/jobs/view/4012345678");
      const title = say("run.restricted.title", { site: "linkedin.com" });
      await shown(app.page.getByRole("heading", { name: title }), { timeout: STEP_MS });
      const find = app.page.getByRole("button", { name: say("run.restricted.find") });
      assert.equal(await find.isDisabled(), true);
      // An off button loses its accent, as the empty message box's off Send does.
      const fill = (button: typeof find) =>
        button.evaluate((element) => getComputedStyle(element).backgroundColor);
      const sendButton = app.page.getByRole("button", { name: say("composer.send") });
      assert.equal(await sendButton.isDisabled(), true);
      assert.equal(await fill(find), await fill(sendButton));
      assert.deepEqual(await app.page.evaluate(() => window.applycalm.listApplications()), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "Stop ends a turn at work, and a second Try again replaces the first, which says Codex stopped",
  LIMIT,
  async () => {
    const userData = freshFolder("job-run-stop");
    // Every turn opens the job, then works until it is stopped.
    const turns = [{ calls: CALLS.slice(0, 1), waits: true }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      const stop = page.getByRole("button", { name: say("composer.stop") });
      await stop.click({ timeout: STEP_MS });
      await shown(page.getByText(say("run.ended.byPerson")), { timeout: STEP_MS });
      assert.deepEqual(await endings(page), ["ended: byPerson"]);
      // Two presses of Try again: the second turn stops the first, and works on.
      await page.evaluate(async (id) => {
        await Promise.all([window.applycalm.tryJobAgain(id), window.applycalm.tryJobAgain(id)]);
      }, shownId(page));
      await shown(page.getByText(say("run.ended.stopped")), { timeout: STEP_MS });
      await shown(stop, { timeout: STEP_MS });
      assert.deepEqual(await endings(page), ["ended: byPerson", "failed: stopped", "working"]);
      await stop.click();
      await shown(page.getByText(say("run.ended.byPerson")).nth(1), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test(
  "the job and the route the agent keeps show while its turn still works (Next 43)",
  LIMIT,
  async () => {
    const userData = freshFolder("job-run-shown-at-once");
    // The turn keeps the job and proposes the route after its last browser call, then works on.
    const turns = [{ calls: CALLS.slice(0, 4), waits: true }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      const stop = page.getByRole("button", { name: say("composer.stop") });
      await shown(stop, { timeout: STEP_MS });
      await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
      const evidence = CALLS[3]?.arguments;
      if (evidence === undefined || !("evidence" in evidence)) throw new Error("No route call");
      await shown(page.getByText(evidence.evidence), { timeout: STEP_MS });
      assert.ok(await stop.isVisible());
      assert.deepEqual(await endings(page), ["working"]);
      await stop.click();
      await shown(page.getByText(say("run.ended.byPerson")), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

// The run a job link starts has no ac_handoff and never gives the tab to the person, so a refused
// button's answer tells its agent to go on (§4.4).
void test(
  "a button refused in the run a job link starts tells the agent to go on, as it cannot hand over",
  LIMIT,
  async () => {
    const userData = freshFolder("job-run-button");
    const link = forms.pageUrl("choice-posts-here");
    const first = firstTurnCalls(link);
    const calls = [...first.slice(0, 2), click("Send"), ...first.slice(2, 3)];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(calls)}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    try {
      await send(app.page, messagesOf("en"), link);
      await shown(app.page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
      const [clicked, ...more] = heard(userData, "ac_browser_act");
      assert.deepEqual(more, []);
      assert.match(JSON.stringify(clicked), /This is for the person/);
      assert.doesNotMatch(JSON.stringify(clicked), /ac_handoff|the person's now/);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});
