// The fit card through the real app (ARCHITECTURE §7, step 2): once the job's route is settled, a
// turn proposes one of the person's CVs, and the person keeps it, picks another or skips the job.
// ApplyCalm picks each turn (PROGRESS, Questions 12): a job board needs no site, Try again goes on
// with the turn that is due, and a yes while a turn works lets that turn end.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, STEP_MS, watchFront, shownAt } from "./app.ts";
import {
  appWith,
  changeDefault,
  FIT_TURN,
  fitCard,
  IMPORT_TURN,
  importCvs,
  STRENGTH,
  toFitCard,
} from "./fit-steps.ts";
import {
  askedAt,
  endings,
  firstTurnCalls,
  heard,
  JOB,
  kindsShown,
  send,
  stopNote,
  shownId,
  siteCard,
  untilKind,
} from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: LINK, form: FORM };
const CALLS = firstTurnCalls(FORM);
/** What a first turn asks for that it is not given: the profile, the CVs and a helper. */
const ASKS = [
  { name: "ac_profile_get", arguments: {} },
  { name: "ac_experience_search", arguments: { query: "maps" } },
  { name: "ac_resume_list", arguments: {} },
  { name: "ac_delegate", arguments: { task: "Read the profile and say what it holds." } },
  { name: "ac_task_status", arguments: { taskId: 1 } },
];
/**
 * The fit turn, which asks for all the first turn asked for, the same way, then proposes a CV. The
 * helper it starts may take a scripted turn before the fit turn's end stops it, so the tailoring
 * turn stays last: the last one repeats, and Tailor and fill gets it either way.
 */
const FIT_ASKS = { calls: [...ASKS, ...FIT_TURN.calls] };
/** Whether each call of `tool` the fake harness made was answered, the first first. */
const answered = (userData: string, tool: string) =>
  heard(userData, tool).map((answer) => answer !== undefined);
/** Whether a tool's answer is a failure. */
const Answer = Schema.Struct({ isError: Schema.Boolean });
/** A helper the turn started, with the task it can be asked about. */
const Started = Schema.Struct({
  isError: Schema.Literal(false),
  structuredContent: Schema.Struct({ taskId: Schema.Int, status: Schema.Literal("working") }),
});
/** The answer to the call of `tool` at `at`, the first first. */
const answerOf = (userData: string, tool: string, at: number) =>
  Schema.decodeUnknownSync(Answer)(heard(userData, tool)[at]);
/** A tool's refusal, whose words the server sends as the failure's message. */
const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
/** The tailoring turn Tailor and fill starts, which finds nothing to change. */
const TAILOR_TURN = { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] };

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the fit card proposes a CV after the person's yes, and its Tailor and fill, the one main action, keeps the one picked`,
    LIMIT,
    async () => {
      const turns = [IMPORT_TURN, { calls: [...ASKS, ...CALLS] }, FIT_ASKS, TAILOR_TURN];
      const app = await appWith(`fit-tailor-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        const card = await toFitCard(page, say, PAGES);
        const support = card.getByRole("radio", { name: /Support/ });
        assert.equal(await support.getAttribute("aria-checked"), "true");
        await shown(card.getByText(say("fit.proposed"), { exact: true }));
        // The fit is the fit turn's own: the first turn kept none.
        await shown(card.getByText(STRENGTH, { exact: true }));
        // The first turn opens pages before the person's yes, so the server answers none of its
        // calls for the profile, a CV or a helper. The fit turn opens no page, and the same calls
        // are answered, so the first turn's were refused for the tool and not for what they sent.
        for (const tool of ["ac_profile_get", "ac_experience_search", "ac_delegate"]) {
          assert.deepEqual(answered(app.userData, tool), [false, true], tool);
        }
        assert.deepEqual(answered(app.userData, "ac_task_status"), [false, true]);
        assert.deepEqual(answered(app.userData, "ac_resume_list"), [false, true, true]);
        for (const tool of ["ac_profile_get", "ac_experience_search", "ac_resume_list"]) {
          assert.equal(answerOf(app.userData, tool, 1).isError, false, tool);
        }
        // The fit turn's helper starts as a task of its own. Task 1 is none of the fit turn's, so
        // ac_task_status answers that it found no such helper.
        const [, delegated] = heard(app.userData, "ac_delegate");
        assert.notEqual(Schema.decodeUnknownSync(Started)(delegated).structuredContent.taskId, 1);
        const [, status] = heard(app.userData, "ac_task_status");
        assert.equal(
          Schema.decodeUnknownSync(Refused)(status).content[0].text.message,
          "No helper task with that id belongs to this run.",
        );
        // The card's Tailor and fill is the step's one main action, and sends the CV picked on
        // it. The header offers no second one while the card waits (gap review, finding 5).
        const header = page.locator("header");
        assert.equal(await header.getByRole("button", { name: say("fit.tailor") }).count(), 0);
        assert.equal(await header.locator("button.bg-accent").count(), 0);
        await card.getByRole("radio", { name: /Maps/ }).click();
        await changeDefault(page, say, app.userData);
        const maps = card.getByRole("radio", { name: /Maps/ });
        assert.equal(await maps.getAttribute("aria-checked"), "true");
        const tailor = card.getByRole("button", { name: say("fit.tailor") });
        assert.equal(await tailor.evaluate((button) => button.matches(".bg-accent")), true);
        await tailor.click();
        await shown(card.getByText(say("fit.chosen"), { exact: true }), { timeout: STEP_MS });
        await shown(card.locator("[data-cv]").getByText("Maps"));
        // The choice starts the tailoring turn, which ends before the app closes.
        await untilKind(page, "tailor");
        const kinds = await kindsShown(page);
        assert.deepEqual(kinds.slice(kinds.indexOf("fit")), [
          "fit",
          "cvChoice",
          "agentUsed",
          "tailor",
        ]);
        const used = await page.evaluate(() => window.applycalm.listCvs());
        assert.deepEqual(
          used.map((cv) => [cv.name, cv.lastUsedAt !== null]),
          [
            ["Maps", true],
            ["Support", false],
          ],
        );
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, the fit card proposes a CV after the person's yes, and Skip moves the application to Archived`,
    LIMIT,
    async () => {
      const turns = [IMPORT_TURN, { calls: CALLS }, FIT_TURN];
      const app = await appWith(`fit-skip-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        const card = await toFitCard(page, say, PAGES);
        await card.getByRole("button", { name: say("fit.skip") }).click();
        await shown(card.getByText(say("fit.skipped"), { exact: true }), { timeout: STEP_MS });
        assert.equal(await card.getByRole("radio").count(), 0);
        assert.deepEqual((await kindsShown(page)).slice(-2), ["fit", "skip"]);
        const [skipped] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(skipped?.status, "archived");
        // Skip is the person's move to Archived, which the record lists (Questions 16).
        // The sidebar shows at a size where the Workspace leaves room for it, as a person sees it.
        await setPageSize(page, { width: 1280, height: 800 });
        await page
          .locator("[data-part=sidebar]")
          .getByRole("link", { name: say("frame.applications") })
          .click();
        await page.locator("main").getByRole("link", { name: JOB.role }).click();
        const activity = page.locator('section[data-part="record"] ol li span:last-child');
        await shown(activity.nth(1), { timeout: STEP_MS });
        assert.deepEqual(await activity.allTextContents(), [
          say("record.saved"),
          say("record.moved", { status: say("status.archived") }),
        ]);
      } finally {
        await app.close();
      }
    },
  );
}

/** The first turn on a job board: no site to confirm, so it asks nothing. */
const BOARD_TURN = {
  calls: [
    ...CALLS.slice(0, 3),
    {
      name: "ac_route_propose",
      arguments: { kind: "board_only", evidence: "Only a job board lists this role." },
    },
  ],
};

/** Stops the turn at work with the composer's Stop, then presses Try again on the note. */
async function stopThenTryAgain(page: Page, say: Say): Promise<void> {
  await page
    .getByRole("button", { name: say("composer.stop"), exact: true })
    .click({ timeout: STEP_MS });
  await shown(stopNote(page, say), { timeout: STEP_MS });
  await page.getByRole("button", { name: say("run.tryAgain") }).click();
}

/** Reads the runs until the first turn has ended and the fit turn works, so Stop stops that one. */
async function untilFitWorks(page: Page): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const works = async (): Promise<void> => {
    if ((await endings(page)).join() === "ended,working") return;
    if (Date.now() > deadline) throw new Error("The fit turn was not at work in time");
    await works();
  };
  await works();
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a first turn that ends on a job board goes straight on to the fit card, with no site to confirm`,
    LIMIT,
    async () => {
      const turns = [IMPORT_TURN, BOARD_TURN, FIT_TURN];
      const app = await appWith(`fit-board-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        await send(page, say, LINK);
        await fitCard(page, say);
        assert.equal((await kindsShown(page)).includes("site"), false);
        assert.deepEqual(await endings(page), ["ended", "ended"]);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, Try again after a Stop in the fit turn proposes the CV, and reads the job and asks about the site no more`,
    LIMIT,
    async () => {
      const stopped = { calls: FIT_TURN.calls.slice(0, 1), waits: true };
      const turns = [IMPORT_TURN, { calls: CALLS }, stopped, FIT_TURN];
      const app = await appWith(`fit-stop-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        await send(page, say, LINK);
        await (
          await siteCard(page, say, FORM)
        )
          .getByRole("button", { name: say("site.confirm") })
          .click();
        await untilFitWorks(page);
        await stopThenTryAgain(page, say);
        await fitCard(page, say);
        assert.equal((await kindsShown(page)).filter((kind) => kind === "site").length, 1);
        assert.deepEqual(await endings(page), ["ended", "ended: byPerson", "ended"]);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a yes while the first turn still works stops nothing, and Try again goes on to the fit card`,
    LIMIT,
    async () => {
      const working = { calls: CALLS, waits: true };
      const app = await appWith(`fit-yes-working-${language}`, language, [
        IMPORT_TURN,
        working,
        FIT_TURN,
      ]);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        await send(page, say, LINK);
        await shownAt(page, /workspace\/\d+/, { timeout: STEP_MS });
        // While a turn works, the page shows only what the browser tools changed (PROGRESS, Next
        // 43), so the site card is not drawn yet.
        await untilKind(page, "site");
        const domain = new URL(FORM).hostname;
        await page.evaluate(
          (answer) => window.applycalm.answerSite({ ...answer, confirmed: true }),
          {
            application: shownId(page),
            domain,
            asked: await askedAt(page),
          },
        );
        await stopThenTryAgain(page, say);
        await fitCard(page, say);
        assert.deepEqual(await endings(page), ["ended: byPerson", "ended"]);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "in en, Tailor and fill while the fit turn still works lets it end, and tailoring goes on after it",
  LIMIT,
  async () => {
    // The fit turn ends only once the test makes this file, after the person's choice.
    const cue = join(freshFolder("fit-cue"), "fit-ends");
    const fit = { ...FIT_TURN, endsWhen: cue };
    const turns = [IMPORT_TURN, { calls: CALLS }, fit, TAILOR_TURN];
    const app = await appWith("fit-tailor-working", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, LINK);
      await (
        await siteCard(page, say, FORM)
      )
        .getByRole("button", { name: say("site.confirm") })
        .click();
      await untilKind(page, "fit");
      // While a turn works, the page draws no card the turn's CV tools added (Next 43), so the
      // choice goes through the page's bridge, as the card's Tailor and fill sends it.
      await page.evaluate((choice) => window.applycalm.chooseCv(choice), {
        application: shownId(page),
        cv: "2",
        language: "en",
      });
      assert.deepEqual(await endings(page), ["ended", "working"]);
      writeFileSync(cue, "");
      await untilKind(page, "tailor");
      const kinds = await kindsShown(page);
      assert.deepEqual(kinds.slice(kinds.indexOf("fit")), [
        "fit",
        "cvChoice",
        "agentUsed",
        "tailor",
      ]);
      assert.deepEqual(await endings(page), ["ended", "ended", "ended"]);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, a job skipped, then moved back to In progress, offers the fit card again, and Tailor and fill goes on",
  LIMIT,
  async () => {
    const turns = [IMPORT_TURN, { calls: CALLS }, FIT_TURN, TAILOR_TURN];
    const app = await appWith("fit-moved-back", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const card = await toFitCard(page, say, PAGES);
      await card.getByRole("button", { name: say("fit.skip") }).click();
      await shown(card.getByText(say("fit.skipped"), { exact: true }), { timeout: STEP_MS });
      // The person moves it back with the header's Move to, as on any application.
      await page.locator('header [data-part="status"]').click();
      await page.getByRole("option", { name: say("status.inProgress") }).click();
      await shown(card.getByText(say("fit.reopened"), { exact: true }), { timeout: STEP_MS });
      assert.equal(await card.getByText(say("fit.skipped"), { exact: true }).count(), 0);
      // The card waits under the status the person chose, which no card answer changed yet.
      const [waiting] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(waiting?.status, "inProgress");
      await card.getByRole("button", { name: say("fit.tailor") }).click();
      await shown(card.getByText(say("fit.chosen"), { exact: true }), { timeout: STEP_MS });
      await untilKind(page, "tailor");
      const kinds = await kindsShown(page);
      assert.deepEqual(kinds.slice(kinds.indexOf("fit")), [
        "fit",
        "skip",
        "cvChoice",
        "agentUsed",
        "tailor",
      ]);
      // The tailored CV then waits on the person, as after any Tailor and fill.
      const [back] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(back?.status, "needsYou");
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, the fit turn rejects browser, job and route calls while still proposing a CV",
  LIMIT,
  async () => {
    const probingFit = {
      calls: [
        { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
        { name: "ac_browser_act", arguments: { action: { kind: "type", ref: "e1", text: "hi" } } },
        { name: "ac_job_record", arguments: JOB },
        {
          name: "ac_route_propose",
          arguments: { kind: "board_only", evidence: "Only a job board lists this role." },
        },
        ...FIT_TURN.calls,
      ],
    };
    const turns = [IMPORT_TURN, { calls: CALLS }, probingFit];
    const app = await appWith("fit-tools-lockdown", "en", turns);
    const say = messagesOf("en");
    try {
      const { page, userData } = app;
      await importCvs(page);
      await toFitCard(page, say, PAGES);
      for (const tool of ["ac_browser_navigate", "ac_job_record", "ac_route_propose"]) {
        const replies = heard(userData, tool);
        assert.equal(replies.length, 2, `${tool} should have first-turn and fit-turn replies`);
        assert.equal(replies[1], undefined, `${tool} should be refused in the fit turn`);
      }
      assert.deepEqual(heard(userData, "ac_browser_act"), [undefined]);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
