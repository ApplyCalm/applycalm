// The fill turn in the real app (PRD, Journey B steps 6 and 8, and ARCHITECTURE §4.3): after
// Approve CV the agent fills the form on the confirmed site and stops before Submit, the person
// takes the tab by a click in it or by Take control, and Hand back goes on. No attempt to submit
// reaches the form server. Claude chose these while the owner was away (Questions 14).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, type RunningApp, STEP_MS, watchFront } from "./app.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import {
  browserBar,
  click,
  handoff,
  read,
  SUMMARY,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
  upload,
} from "./fill-steps.ts";
import { endings, follows, heard, runsShown, send, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

// The job link is the board's own page, so the tab is on the form once the first turn ends.
const FORM = forms.pageUrl("greenhouse");
// Made-up data only (AGENTS.md, rule 8). The profile holds Rana Example and her email, not a phone.
const PHONE = "+44 20 7946 0000";
const READY =
  "I filled your name, email and phone and attached your CV. Read the form, then submit.";
const NEXT = "I filled your email. Press Next on the form, then Hand back.";

// A Greenhouse board's address, which only names the system: no test reaches it.
const GREENHOUSE_BOARD = "https://boards.greenhouse.io/orchardlane/jobs/4012";
const playbookOf = (url: string) => ({ name: "ac_playbook_get", arguments: { url } });

/**
 * The fill turn that asks for the playbook of a Greenhouse board and of the form, fills four fields
 * and the CV, tries Submit, and hands over a ready form.
 */
const READY_TURN = {
  calls: [
    read,
    playbookOf(GREENHOUSE_BOARD),
    playbookOf(FORM),
    { name: "ac_profile_get", arguments: {} },
    type("First name *", "Rana"),
    type("Last name *", "Example"),
    type("Email *", "rana@example.com"),
    type("Phone", PHONE),
    upload("Resume/CV *", "resume.pdf"),
    // The guard refuses Submit, and gives it to the person.
    click("Submit application"),
    handoff("ready_to_submit", READY),
    // After the handoff the tab is the person's, so this changes nothing.
    type("Phone", "000"),
  ],
};
/** A fill turn that hands over a ready form, then works on, as Codex takes a while to end a turn. */
const HANDED_TURN = { calls: READY_TURN.calls.slice(0, -1), waits: true };
/** A fill turn that types one field, then works until it is stopped. */
const WAITING_TURN = { calls: [read, type("First name *", "Rana")], waits: true };
/** The fill turn after Hand back: one more field, then the form goes on only after Next. */
const NEXT_TURN = {
  calls: [read, type("Email *", "rana@example.com"), handoff("button_needs_human", NEXT)],
};

const fillsIn = (language: "en" | "ar", fills: readonly object[]) => turnsIn(language, FORM, fills);
const tabOf = (app: RunningApp) => tabPage(app, FORM);
const toForm = (page: Page, say: Say) => toFill(page, say, FORM);

/** The person clicks the form's field `field` in the tab, through DevTools, as a click is routed. */
async function personClicks(tab: Page, field: string): Promise<void> {
  const box = await tab.locator(field).boundingBox();
  if (box === null) throw new Error(`The form shows no ${field}`);
  await tab.mouse.click(box.x + 8, box.y + 8);
}

const submitted = () => forms.requests.filter((request) => request.submit);

const PlaybookReply = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.Struct({
    playbook: Schema.NullOr(
      Schema.Struct({ id: Schema.String, status: Schema.String, guidance: Schema.String }),
    ),
  }),
});

/** The app gives a board's address the Greenhouse playbook it ships, and the form's own none. */
function checkPlaybooks(userData: string): void {
  const [board, form, ...more] = heard(userData, "ac_playbook_get").map((reply) =>
    Schema.decodeUnknownSync(PlaybookReply)(reply),
  );
  assert.deepEqual(more, []);
  assert.equal(board?.isError, false);
  const greenhouse = board?.structuredContent.playbook;
  assert.deepEqual([greenhouse?.id, greenhouse?.status], ["greenhouse", "draft"]);
  assert.match(greenhouse?.guidance ?? "", /^> \*\*Draft\.\*\*[^]*## Form quirks/);
  assert.deepEqual(form, { isError: false, structuredContent: { playbook: null } });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the agent fills the form and attaches the CV, stops before Submit, and the form waits as ready`,
    LIMIT,
    async () => {
      const app = await appWith(
        `fill-ready-${language}`,
        language,
        fillsIn(language, [READY_TURN]),
      );
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toForm(page, say);
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await ready.waitFor({ timeout: STEP_MS });
        await page.getByText(READY).waitFor();
        // Four fields once each, three of them the profile's facts, and the CV it attached.
        const counts = await ready.locator("dd").allTextContents();
        const shown = (value: number) => new Intl.NumberFormat(language).format(value);
        assert.deepEqual(counts, [4, 3, 0, 0].map(shown));
        await ready.getByText("resume.pdf").waitFor();
        await untilEnded(page, "ended");
        checkPlaybooks(app.userData);
        const tab = tabOf(app);
        assert.deepEqual(
          await Promise.all(
            ["#first_name", "#last_name", "#email", "#phone"].map((field) =>
              tab.locator(field).inputValue(),
            ),
          ),
          ["Rana", "Example", "rana@example.com", PHONE],
        );
        const files = await tab
          .locator("#resume")
          .evaluate((input) =>
            input instanceof HTMLInputElement
              ? [...(input.files ?? [])].map((file) => file.name)
              : [],
          );
        assert.deepEqual(files, ["resume.pdf"]);
        const [application] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(application?.status, "ready");
        await page
          .locator("header")
          .getByRole("button", { name: say("workspace.markApplied") })
          .waitFor();
        await browserBar(page).getByText(say("browser.personDriving")).waitFor();
        assert.deepEqual(submitted(), []);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a click of the person's in the tab ends the fill turn, and Hand back fills on until Next",
  LIMIT,
  async () => {
    const turns = fillsIn("en", [WAITING_TURN, NEXT_TURN]);
    const app = await appWith("fill-click", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toForm(page, say);
      const bar = browserBar(page);
      await bar.getByRole("button", { name: say("browser.takeControl") }).waitFor();
      const tab = tabOf(app);
      await personClicks(tab, "#last_name");
      await untilEnded(page, "ended: tookControl");
      await page.getByText(say("run.ended.tookControl")).waitFor({ timeout: STEP_MS });
      await tab.locator("#last_name").fill("Example");
      await bar.getByRole("button", { name: say("browser.handBack") }).click();
      await page.getByText(NEXT).waitFor({ timeout: STEP_MS });
      await untilEnded(page, "ended");
      await bar.getByRole("button", { name: say("browser.handBack") }).waitFor();
      assert.deepEqual(
        await Promise.all(
          ["#first_name", "#last_name", "#email"].map((field) => tab.locator(field).inputValue()),
        ),
        ["Rana", "Example", "rana@example.com"],
      );
      const [application] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(application?.status, "needsYou");
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in ar, Take control ends the fill turn, and the tab is the person's",
  LIMIT,
  async () => {
    const app = await appWith("fill-take-ar", "ar", fillsIn("ar", [WAITING_TURN]));
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await toForm(page, say);
      const bar = browserBar(page);
      await bar.getByRole("button", { name: say("browser.takeControl") }).click();
      await untilEnded(page, "ended: tookControl");
      await page.getByText(say("run.ended.tookControl")).waitFor({ timeout: STEP_MS });
      await bar.getByText(say("browser.personDriving")).waitFor();
      await bar.getByRole("button", { name: say("browser.handBack") }).waitFor();
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

const Messages = Schema.Struct({ messages: Schema.Array(Schema.String) });
const readMessages = Schema.decodeUnknownSync(Schema.fromJsonString(Messages));
const MESSAGE = "Leave the phone field empty, please.";

void test(
  "in en, a message after Take control leaves the tab with the person, and the fill after Hand back reads it",
  LIMIT,
  async () => {
    const app = await appWith("fill-message-en", "en", fillsIn("en", [WAITING_TURN, NEXT_TURN]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toForm(page, say);
      const bar = browserBar(page);
      await bar.getByRole("button", { name: say("browser.takeControl") }).click();
      await untilEnded(page, "ended: tookControl");
      const before = (await runsShown(page)).length;
      await send(page, say, MESSAGE);
      await page
        .locator('[data-from="person"]')
        .getByText(MESSAGE, { exact: true })
        .waitFor({ timeout: STEP_MS });
      assert.equal((await runsShown(page)).length, before);
      await bar.getByText(say("browser.personDriving")).waitFor();
      await bar.getByRole("button", { name: say("browser.handBack") }).click();
      await page.getByText(NEXT).waitFor({ timeout: STEP_MS });
      const fills = toldData(app.userData)
        .slice(-2)
        .map((data) => readMessages(data).messages);
      assert.deepEqual(fills, [[], [MESSAGE]]);
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

// The employer's own page frames the board from another site of this machine, as an employer
// that embeds its application system does. The person confirms the board's site (ARCHITECTURE §4.5).
const EMPLOYER = forms.pageUrl("employer");
const BOARD = `http://localhost:${new URL(FORM).port}/greenhouse`;

void test(
  "in en, the agent fills a form framed from the board's own site the person confirmed, and stops before Submit",
  LIMIT,
  async () => {
    const app = await appWith("fill-framed", "en", turnsIn("en", BOARD, [READY_TURN]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: EMPLOYER, form: BOARD });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await page.getByText(SUMMARY).waitFor({ timeout: STEP_MS });
      await page
        .locator("header")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      const ready = page.locator("article").filter({ hasText: say("ready.filled") });
      await ready.waitFor({ timeout: STEP_MS });
      await untilEnded(page, "ended");
      const form = tabPage(app, EMPLOYER).frameLocator('iframe[title="Application form"]');
      assert.deepEqual(
        await Promise.all(
          ["#first_name", "#last_name", "#email", "#phone"].map((field) =>
            form.locator(field).inputValue(),
          ),
        ),
        ["Rana", "Example", "rana@example.com", PHONE],
      );
      const [application] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(application?.status, "ready");
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

const WORDS = "I left the optional cover letter empty.";

void test(
  "in en, the agent's words after it handed over a ready form show below it, and the form still waits as ready",
  LIMIT,
  async () => {
    const app = await appWith("fill-words", "en", fillsIn("en", [{ ...READY_TURN, says: WORDS }]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toForm(page, say);
      await page.getByText(WORDS, { exact: true }).waitFor({ timeout: STEP_MS });
      await untilEnded(page, "ended");
      assert.equal(await follows(page, READY, WORDS), true);
      const [application] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(application?.status, "ready");
      await page
        .locator("header")
        .getByRole("button", { name: say("workspace.markApplied") })
        .waitFor();
      await browserBar(page).getByText(say("browser.personDriving")).waitFor();
      assert.equal(
        await browserBar(page)
          .getByRole("button", { name: say("browser.handBack") })
          .count(),
        0,
      );
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "after the agent handed over a ready form, a click in the tab is the person's own and ends nothing",
  LIMIT,
  async () => {
    const app = await appWith("fill-handed-click", "en", fillsIn("en", [HANDED_TURN]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toForm(page, say);
      await page
        .locator("article")
        .filter({ hasText: say("ready.filled") })
        .waitFor({ timeout: STEP_MS });
      // The turn still works, and the person drives the tab, with no Take control to press.
      assert.equal((await endings(page)).at(-1), "working");
      const bar = browserBar(page);
      await bar.getByText(say("browser.personDriving")).waitFor();
      assert.equal(await bar.getByRole("button", { name: say("browser.takeControl") }).count(), 0);
      const tab = tabOf(app);
      await personClicks(tab, "#phone");
      // The field took the focus, so the app saw the click before the person's Stop below.
      await tab.waitForFunction(() => document.activeElement?.id === "phone");
      await page.getByRole("button", { name: say("composer.stop") }).click();
      await untilEnded(page, "ended: byPerson");
      assert.equal(await page.getByText(say("run.ended.tookControl")).count(), 0);
      const [application] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(application?.status, "ready");
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});
