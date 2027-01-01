import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import {
  browserBar,
  choose,
  click,
  handoff,
  read,
  SUMMARY,
  tabPage,
  toFill,
  turnsIn,
  untilEnded,
} from "./fill-steps.ts";
import { heard, runsShown, shownId, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const background = watchFront();
const forms = await startFormServer();
after(async () => forms.close());
const form = forms.pageUrl("greenhouse");

/** What the person answered in the application the page shows, as its record keeps it. */
const answersKept = async (page: Page) =>
  (await runsShown(page))
    .flatMap((run) => run.events)
    .flatMap((event) => (event.kind === "answer" && "text" in event ? [event.text] : []));

for (const action of ["take", "login"]) {
  void test(`in ar, an answer after ${action} waits for Hand back`, LIMIT, async () => {
    const first =
      action === "take"
        ? { ...ASK_TURN, waits: true }
        : { calls: [...ASK_TURN.calls, handoff("login_required", "Please sign in.")] };
    const turns = turnsIn("ar", form, [first, ANSWERED_TURN]);
    const app = await appWith(`answers-${action}-ar`, "ar", turns);
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await toFill(page, say, form, "question");
      const bar = browserBar(page);
      if (action === "take")
        await bar.getByRole("button", { name: say("browser.takeControl") }).click();
      await untilEnded(page, action === "take" ? "ended: tookControl" : "ended");
      const before = (await runsShown(page)).length;
      const card = page.locator("article").filter({ hasText: WHY });
      const answer = card.getByRole("textbox", { name: say("question.answer") });
      await shown(answer);
      await answer.fill(ANSWER);
      await card.getByRole("button", { name: say("question.send") }).click();
      await shown(card.getByText(ANSWER));
      const back = bar.getByRole("button", { name: say("browser.handBack") });
      await shown(back, { timeout: STEP_MS });
      const field = tabPage(app, form).locator("#question_why");
      assert.equal(await field.inputValue(), "");
      assert.equal((await runsShown(page)).length, before);
      const [waiting] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(waiting?.status, "needsYou");
      await back.click();
      await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
        timeout: STEP_MS,
      });
      await untilEnded(page, "ended");
      assert.equal((await runsShown(page)).length, before + 1);
      assert.equal(await field.inputValue(), ANSWER);
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      await app.close();
    }
  });
}

async function untilRefused(app: Awaited<ReturnType<typeof appWith>>) {
  const deadline = Date.now() + STEP_MS;
  while (
    !JSON.stringify(heard(app.userData, "ac_browser_act").at(-1)).includes("This is for the person")
  ) {
    if (Date.now() > deadline) throw new Error("No button refusal");
    await runsShown(app.page);
  }
}

for (const action of ["login", "refusal", "quit"])
  void test(
    `after ${action}, reopening and answering still waits for Hand back`,
    LIMIT,
    async () => {
      const last =
        action === "login"
          ? handoff("login_required", "Please sign in.")
          : click("Submit application");
      const first = { calls: [...ASK_TURN.calls, last], waits: action === "quit" };
      const app = await appWith(`answers-reopen-${action}`, "en", turnsIn("en", form, [first]));
      const say = messagesOf("en");
      let id: string;
      try {
        await toFill(app.page, say, form, "question");
        if (action === "quit") await untilRefused(app);
        else await untilEnded(app.page, "ended");
        if (action !== "login")
          assert.match(
            JSON.stringify(heard(app.userData, "ac_browser_act").at(-1)),
            /This is for the person/,
          );
        id = shownId(app.page);
      } finally {
        await app.close();
      }
      const again = await startApp(app.userData);
      try {
        const { page } = again;
        await page.evaluate((application) => {
          location.hash = `#workspace/${application}`;
        }, id);
        const card = page.locator("article").filter({ hasText: WHY });
        await shown(card);
        const before = await runsShown(page);
        await card.getByRole("textbox").fill(ANSWER);
        await card.getByRole("button", { name: say("question.send") }).click();
        await shown(card.getByText(ANSWER));
        await shown(browserBar(page).getByRole("button", { name: say("browser.handBack") }));
        const [waiting] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(waiting?.status, "needsYou");
        assert.equal((await runsShown(page)).length, before.length);
      } finally {
        await again.close();
      }
    },
  );

for (const login of [true, false])
  void test(
    `a fresh answer after a held form ${login ? "waits for login" : "resumes the fill"} as the asking turn ends`,
    LIMIT,
    async () => {
      const cue = join(freshFolder(`held-while-asking-${login}`), "finish");
      const site = forms.pageUrl("choice-posts-here");
      const asks = { name: "ac_ask_user", arguments: { question: WHY } };
      const calls = [read, choose("Start date", "March"), asks];
      const first = {
        calls: login ? [...calls, handoff("login_required", "Please sign in.")] : calls,
        endsWhen: cue,
      };
      const second = { calls: [read, handoff("button_needs_human", "Please check the form.")] };
      const app = await appWith(`answer-held-${login}`, "en", turnsIn("en", site, [first, second]));
      try {
        const { page } = app;
        const say = messagesOf("en");
        await toFill(page, say, site, login ? "handoff" : "question");
        await untilKind(page, "held");
        await shown(page.getByRole("button", { name: say("feed.sendIt") }));
        const id = shownId(page);
        const view = await page.evaluate((job) => window.applycalm.getJob(job), id);
        assert.equal(view.heldOpen.length, 1);
        await page.evaluate((reply) => window.applycalm.answerQuestion(reply), {
          application: id,
          number: 1,
          text: ANSWER,
          save: false,
        });
        writeFileSync(cue, "");
        if (login) {
          await untilEnded(page, "ended");
          await shown(browserBar(page).getByRole("button", { name: say("browser.handBack") }));
          assert.deepEqual(await answersKept(page), [ANSWER]);
          const paused = await page.evaluate((job) => window.applycalm.getJob(job), id);
          assert.equal(paused.runs.length, view.runs.length);
          assert.deepEqual(paused.heldOpen, view.heldOpen);
          return;
        }
        await shown(page.getByText("Please check the form."), { timeout: STEP_MS });
        await untilEnded(page, "ended");
        assert.equal((await runsShown(page)).length, view.runs.length + 1);
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );

for (const ready of [true, false])
  void test(
    `an answer while ending a ${ready ? "ready handoff" : "button refusal"} respects the tab`,
    LIMIT,
    async () => {
      const cue = join(freshFolder(`answer-ending-${ready}`), "finish");
      const last = ready
        ? handoff("ready_to_submit", "Check the form.")
        : click("Submit application");
      const first = { calls: [...ASK_TURN.calls, last], endsWhen: cue };
      const app = await appWith(
        `ending-${ready}`,
        "en",
        turnsIn("en", form, [first, ANSWERED_TURN]),
      );
      const say = messagesOf("en");
      try {
        const { page } = app;
        await toFill(page, say, form, ready ? "handoff" : "question");
        const id = shownId(page);
        const deadline = Date.now() + STEP_MS;
        while (!(await page.evaluate((job) => window.applycalm.getJob(job), id)).personsTab) {
          if (Date.now() > deadline) throw new Error("The person never got the tab");
        }
        await page.evaluate((reply) => window.applycalm.answerQuestion(reply), {
          application: id,
          number: 1,
          text: ANSWER,
          save: false,
        });
        writeFileSync(cue, "");
        if (ready) {
          await shown(
            page
              .locator("article")
              .filter({ hasText: say("ready.filled") })
              .nth(1),
            { timeout: STEP_MS },
          );
        } else {
          await shown(browserBar(page).getByRole("button", { name: say("browser.handBack") }));
          const [job] = await page.evaluate(() => window.applycalm.listApplications());
          assert.equal(job?.status, "needsYou");
        }
        await untilEnded(page, "ended");
        assert.equal(
          await tabPage(app, form).locator("#question_why").inputValue(),
          ready ? ANSWER : "",
        );
      } finally {
        await app.close();
      }
    },
  );

void test(
  "a form refused at the tab limit waits for Hand back after an answer",
  LIMIT,
  async () => {
    const site = forms.pageUrl("choice-posts");
    const ask = { name: "ac_ask_user", arguments: { question: WHY } };
    const first = { calls: [read, ask, choose("Start date", "March")] };
    const app = await appWith("answer-tab-limit", "en", turnsIn("en", site, [first]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: site, form: site });
      await fit.getByRole("button", { name: say("fit.tailor") }).click();
      await shown(page.getByText(SUMMARY));
      await tabPage(app, site).evaluate(() => {
        for (let i = 0; i < 9; i += 1) window.open("/account");
      });
      await page.getByRole("button", { name: say("workspace.approveCv") }).click();
      await untilKind(page, "question");
      await untilEnded(page, "ended");
      assert.match(JSON.stringify(heard(app.userData, "ac_browser_act").at(-1)), /page then tried/);
      const id = shownId(page);
      const before = await page.evaluate((job) => window.applycalm.getJob(job), id);
      assert.deepEqual(before.heldOpen, []);
      await page.evaluate((reply) => window.applycalm.answerQuestion(reply), {
        application: id,
        number: 1,
        text: ANSWER,
        save: false,
      });
      assert.deepEqual(await answersKept(page), [ANSWER]);
      await shown(browserBar(page).getByRole("button", { name: say("browser.handBack") }));
      const [job] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(job?.status, "needsYou");
      assert.equal((await runsShown(page)).length, before.runs.length);
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      await app.close();
    }
  },
);

void test("the app stayed in the background", background);
