// The fill turn in the real app (PRD, Journey B steps 6 and 8, and ARCHITECTURE §4.3): after
// Approve CV the agent fills the form on the confirmed site and stops before Submit, the person
// takes the tab by a click in it or by Take control, and Hand back goes on. No attempt to submit
// reaches the form server. Claude chose these while the owner was away (Questions 14).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, type RunningApp, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { endings, firstTurnCalls, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

// The job link is the board's own page, so the tab is on the form once the first turn ends.
const FORM = forms.pageUrl("greenhouse");
const SUMMARY = "Frontend engineer who builds the map renderers couriers read.";
const TAILOR_TURN = {
  calls: [
    {
      name: "ac_resume_propose_diff",
      arguments: { patches: [{ kind: "replace_summary", text: SUMMARY, cites: [1] }] },
    },
  ],
};
// Made-up data only (AGENTS.md, rule 8). The profile holds Rana Example and her email, not a phone.
const PHONE = "+44 20 7946 0000";
const named = (role: string, name: string) => ({ refOf: { role, name } });
const read = { name: "ac_browser_snapshot", arguments: {} };
const act = (action: object) => ({ name: "ac_browser_act", arguments: { action } });
const type = (name: string, text: string) =>
  act({ kind: "type", ref: named("textbox", name), text });
const handoff = (reason: string, message: string) => ({
  name: "ac_handoff",
  arguments: { reason, message },
});
const READY =
  "I filled your name, email and phone and attached your CV. Read the form, then submit.";
const NEXT = "I filled your email. Press Next on the form, then Hand back.";

/** The fill turn that fills four fields and the CV, tries Submit, and hands over a ready form. */
const READY_TURN = {
  calls: [
    read,
    { name: "ac_profile_get", arguments: {} },
    type("First name *", "Rana"),
    type("Last name *", "Example"),
    type("Email *", "rana@example.com"),
    type("Phone", PHONE),
    act({ kind: "upload", ref: named("button", "Resume/CV *"), path: "resume.pdf" }),
    // The guard refuses Submit, and gives it to the person.
    act({ kind: "click", ref: named("button", "Submit application") }),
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

const turnsIn = (language: "en" | "ar", fills: readonly object[]) => [
  importTurn(language),
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  TAILOR_TURN,
  ...fills,
];

/** The tab's own page, as the DevTools connection sees it. */
function tabPage(app: RunningApp): Page {
  const pages = app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages());
  const tab = pages?.find((page) => page.url() === FORM);
  if (tab === undefined) throw new Error("No page of the app shows the form");
  return tab;
}

/** Goes from the job link to the fill turn, past Tailor and fill and Approve CV. */
async function toFill(page: Page, say: Say) {
  await importCvs(page);
  const fit = await toFitCard(page, say, { link: FORM, form: FORM });
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await page.getByText(SUMMARY).waitFor({ timeout: STEP_MS });
  const header = page.locator("header");
  await header.getByRole("button", { name: say("workspace.approveCv") }).click();
  await untilKind(page, "filled");
}

/** The browser pane, whose bar holds the driving mark and Take control or Hand back. */
const browserBar = (page: Page) => page.locator('section[data-part="browser"]');

/** The person clicks the form's field `field` in the tab, through DevTools, as a click is routed. */
async function personClicks(tab: Page, field: string): Promise<void> {
  const box = await tab.locator(field).boundingBox();
  if (box === null) throw new Error(`The form shows no ${field}`);
  await tab.mouse.click(box.x + 8, box.y + 8);
}

/** Waits until the application's last run ended as `ending` says, such as "ended: tookControl". */
async function untilEnded(page: Page, ending: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const ended = async (): Promise<void> => {
    if ((await endings(page)).at(-1) === ending) return;
    if (Date.now() > deadline) throw new Error(`The last run did not end as ${ending} in time`);
    await ended();
  };
  await ended();
}

const submitted = () => forms.requests.filter((request) => request.submit);

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the agent fills the form and attaches the CV, stops before Submit, and the form waits as ready`,
    LIMIT,
    async () => {
      const app = await appWith(
        `fill-ready-${language}`,
        language,
        turnsIn(language, [READY_TURN]),
      );
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say);
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await ready.waitFor({ timeout: STEP_MS });
        await page.getByText(READY).waitFor();
        // Four fields once each, three of them the profile's facts, and the CV it attached.
        const counts = await ready.locator("dd").allTextContents();
        const shown = (value: number) => new Intl.NumberFormat(language).format(value);
        assert.deepEqual(counts, [4, 3, 0, 0].map(shown));
        await ready.getByText("resume.pdf").waitFor();
        await untilEnded(page, "ended");
        const tab = tabPage(app);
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
    const turns = turnsIn("en", [WAITING_TURN, NEXT_TURN]);
    const app = await appWith("fill-click", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say);
      const bar = browserBar(page);
      await bar.getByRole("button", { name: say("browser.takeControl") }).waitFor();
      const tab = tabPage(app);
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
    const app = await appWith("fill-take-ar", "ar", turnsIn("ar", [WAITING_TURN]));
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await toFill(page, say);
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

void test(
  "after the agent handed over a ready form, a click in the tab is the person's own and ends nothing",
  LIMIT,
  async () => {
    const app = await appWith("fill-handed-click", "en", turnsIn("en", [HANDED_TURN]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say);
      await page
        .locator("article")
        .filter({ hasText: say("ready.filled") })
        .waitFor({ timeout: STEP_MS });
      // The turn still works, and the person drives the tab, with no Take control to press.
      assert.equal((await endings(page)).at(-1), "working");
      const bar = browserBar(page);
      await bar.getByText(say("browser.personDriving")).waitFor();
      assert.equal(await bar.getByRole("button", { name: say("browser.takeControl") }).count(), 0);
      const tab = tabPage(app);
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
