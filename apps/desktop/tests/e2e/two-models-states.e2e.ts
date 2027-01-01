// What can stand in the way of "Tailor with two models" (docs/T3_FEATURES.md, row 36): a version
// that still comes, one that changes under the dialog, one that can't be kept, a failed press, two
// equal versions, and the words about a job board and about Ashby. two-models.e2e.ts has the way
// through. No page of Ashby's opens here, as this computer stands in for it.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { cvCard, opens, sidebarRow } from "./fork-steps.ts";
import { shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  compareDialog,
  copyOf,
  firstVersion,
  type Language,
  LUNA,
  namesPage,
  picksSecond,
  picture,
  revisedVersion,
  secondVersion,
  startDialog,
  toFit,
  turnsOf,
  twoAgents,
  usualSize,
  WORDS,
  WORK,
} from "./two-model-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
// Pictures of each state, kept in apps/desktop/dist/e2e/two-models-states for the owner.
const shots = join(import.meta.dirname, "../../dist/e2e/two-models-states");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const BOARD = forms.pageUrl("board-posting");
const ON_ASHBY = "https://jobs.ashbyhq.com/orchard-lane/garden-planner-engineer/application";
const LONG = 14;

/** Takes a state in light in the usual window, and in dark in the smallest one. */
async function state(page: Page, name: string): Promise<void> {
  await picture(page, join(shots, name));
  await picture(page, join(shots, name), { look: "dark", small: true });
}

/** The write each press makes, for the workspace to refuse it alone. */
const KEEPS = "UPDATE OF events_json ON agent_runs WHEN NEW.events_json LIKE '%\"kept\":%'";
const STARTS = "INSERT ON forks";

/** Runs `work` while the workspace refuses the write `press`, as a full disk would. */
async function whileRefused(
  userData: string,
  press: typeof KEEPS | typeof STARTS,
  work: () => Promise<void>,
): Promise<void> {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE), { timeout: STEP_MS });
  try {
    db.exec(`CREATE TRIGGER refuse_press BEFORE ${press}
      BEGIN SELECT RAISE(ABORT, 'made-up refusal'); END`);
    await work();
    db.exec("DROP TRIGGER refuse_press");
  } finally {
    db.close();
  }
}

const compares = async (page: Page, say: Say) => {
  await cvCard(page, say)
    .getByRole("button", { name: say("twoModels.compare") })
    .click();
  await shown(compareDialog(page, say));
};

/** The button that keeps the version of the copy. */
const keeps = (page: Page, say: Say) =>
  compareDialog(page, say).getByRole("button", {
    name: new RegExp(`^${say("twoModels.keep")}`, "u"),
  });
const keepCopy = (page: Page, say: Say) => keeps(page, say).last();
const groundOf = (button: Locator) =>
  button.evaluate((element) => getComputedStyle(element).backgroundColor);

/** The person asks for another version of the copy's CV on a phone, and its agent makes it. */
async function revisesCopy(page: Page, fork: string, comment: string): Promise<void> {
  const revisionOf = () =>
    page.evaluate(async (id) => (await window.applycalm.getJob(id)).tailored?.revision, fork);
  const revision = await revisionOf();
  assert.ok(revision !== undefined);
  await page.evaluate((ask) => window.applycalm.askCvChanges(ask), {
    application: fork,
    revision,
    comments: [{ index: 0, text: comment }],
    dropped: [],
  });
  const deadline = Date.now() + STEP_MS;
  const revised = async (): Promise<void> => {
    if (![undefined, revision].includes(await revisionOf())) return;
    if (Date.now() > deadline) throw new Error("The copy got no other version in time");
    await revised();
  };
  await revised();
}

/** A press the workspace can't save says so and keeps both, and one on an older version too. */
async function refusesWhatIsNotShown(page: Page, say: Say, language: Language, userData: string) {
  const dialog = compareDialog(page, say);
  const words = WORDS[language];
  await whileRefused(userData, KEEPS, async () => {
    await keepCopy(page, say).click();
    await shown(dialog.getByText(say("fork.failed")), { timeout: STEP_MS });
  });
  await dialog.getByText(say("fork.failed")).scrollIntoViewIfNeeded();
  await state(page, `${language}-keep-failed`);
  const copy = await page.evaluate(
    async (origin) =>
      (await window.applycalm.listApplications()).find(({ id }) => id !== origin)?.id,
    shownId(page),
  );
  assert.ok(copy !== undefined);
  await revisesCopy(page, copy, words.comment);
  await shown(dialog.getByText(words.otherSummary));
  await keepCopy(page, say).click();
  await shown(dialog.getByText(say("twoModels.moved")), { timeout: STEP_MS });
  await shown(dialog.getByText(words.revised));
  assert.equal(await dialog.getByText(words.otherSummary).count(), 0);
  await state(page, `${language}-moved`);
}

/** Once the first one's CV is approved and its agent works, only that one can be kept. */
async function refusesWhileItWorks(page: Page, say: Say, language: Language) {
  const card = cvCard(page, say);
  await card.getByRole("button", { name: say("workspace.approveCv") }).click();
  await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }), {
    timeout: STEP_MS,
  });
  await compares(page, say);
  const why = say("fork.refusedWorking", { name: isolated(WORDS[language].role) });
  await shown(compareDialog(page, say).getByText(why));
  assert.equal(await keepCopy(page, say).isDisabled(), true);
  const [on, off] = [keeps(page, say).first(), keepCopy(page, say)];
  assert.notEqual(await groundOf(off), await groundOf(on), "it looks off");
  await state(page, `${language}-refused`);
  await compareDialog(page, say)
    .getByRole("button", { name: say("twoModels.close"), exact: true })
    .click();
  await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
  await shown(page.getByText(say("run.ended.byPerson"), { exact: true }), { timeout: STEP_MS });
}

/** Opens the choice of two models on the fit card, and picks the other Codex model of Work. */
async function picksLuna(page: Page, say: Say, language: Language) {
  const fit = page.locator("article").filter({ hasText: WORDS[language].reason });
  await fit.getByRole("button", { name: say("twoModels.open") }).click({ timeout: STEP_MS });
  await picksSecond(page, say, WORK.name, LUNA.displayName);
  const start = startDialog(page, say).getByRole("button", { name: say("twoModels.start") });
  await shown(start);
  assert.equal(await start.isDisabled(), false);
  return start;
}

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const words = WORDS[language];

  void test(`in ${language}, a version is kept only as it was shown`, LIMIT, async () => {
    const cue = join(shots, `${language}-cue`);
    const turns = turnsOf(language, {
      form: FORM,
      more: LONG,
      after: [
        firstVersion(language),
        { calls: secondVersion(language).calls.map((call) => ({ ...call, when: cue })) },
        revisedVersion(language),
        { calls: [], waits: true },
      ],
    });
    const app = await twoAgents(`two-states-${language}`, language, turns);
    const { page } = app;
    try {
      await usualSize(page);
      await toFit(page, say, language, { link: FORM });
      await namesPage(app, FORM, words.role);
      await (await picksLuna(page, say, language)).click();
      const making = say("twoModels.making", { name: isolated(copyOf(language)) });
      await shown(cvCard(page, say).getByText(making), { timeout: STEP_MS });
      await cvCard(page, say).getByText(making).scrollIntoViewIfNeeded();
      await state(page, `${language}-making`);
      writeFileSync(cue, "");
      await shown(cvCard(page, say).getByText(say("twoModels.ready")), { timeout: STEP_MS });
      rmSync(cue);
      await compares(page, say);
      const last = compareDialog(page, say).getByText(`${words.more} ${String(LONG + 1)}.`);
      await last.last().scrollIntoViewIfNeeded();
      // Which version is which, and its button, stay in sight as the person reads down.
      await shown(keepCopy(page, say));
      await state(page, `${language}-long`);
      await refusesWhatIsNotShown(page, say, language, app.userData);
      await compareDialog(page, say)
        .getByRole("button", { name: say("twoModels.close"), exact: true })
        .click();
      await refusesWhileItWorks(page, say, language);
    } finally {
      await app.close();
    }
  });

  void test(`in ${language}, two equal versions leave only the copy to delete`, LIMIT, async () => {
    const made = [firstVersion(language), firstVersion(language)];
    const turns = turnsOf(language, { form: FORM, after: made });
    const app = await twoAgents(`two-equal-${language}`, language, turns);
    const { page } = app;
    try {
      await usualSize(page);
      await toFit(page, say, language, { link: FORM });
      await namesPage(app, FORM, words.role);
      await (await picksLuna(page, say, language)).click();
      const origin = shownId(page);
      const card = cvCard(page, say);
      await shown(card.getByText(say("twoModels.alike")), { timeout: STEP_MS });
      assert.equal(await card.getByRole("button", { name: say("twoModels.compare") }).count(), 0);
      const deletes = card.getByRole("button", { name: say("twoModels.deleteAlike") });
      await deletes.scrollIntoViewIfNeeded();
      await state(page, `${language}-alike`);
      await sidebarRow(page, copyOf(language)).click();
      await shown(cvCard(page, say).getByText(say("twoModels.alike")), { timeout: STEP_MS });
      await opens(page, origin);
      await deletes.click();
      const asked = page.getByRole("dialog").or(page.getByRole("alertdialog"));
      await shown(asked.getByText(copyOf(language), { exact: true }));
      await asked.getByRole("button", { name: say("commands.delete"), exact: true }).click();
      await shown(sidebarRow(page, copyOf(language)), { state: "detached", timeout: STEP_MS });
      assert.equal(shownId(page), origin);
      await shown(card.getByRole("button", { name: say("workspace.approveCv") }));
    } finally {
      await app.close();
    }
  });

  void test(
    `in ${language}, a job board has its warning, and a failed press starts nothing`,
    LIMIT,
    async () => {
      const turns = turnsOf(language, { form: BOARD, board: true });
      const app = await twoAgents(`two-board-${language}`, language, turns);
      const { page } = app;
      try {
        await usualSize(page);
        await toFit(page, say, language, { link: BOARD, board: true });
        await namesPage(app, BOARD, words.role);
        const start = await picksLuna(page, say, language);
        const dialog = startDialog(page, say);
        await shown(dialog.getByText(say("twoModels.siteBoard")));
        await shown(dialog.getByText(say("site.boardRisk")));
        await state(page, `${language}-board`);
        const stands = () =>
          page.evaluate(async (id) => {
            const { runs, tailored, working } = await window.applycalm.getJob(id);
            const listed = await window.applycalm.listApplications();
            return { runs, tailored, working, applications: listed.length };
          }, shownId(page));
        const before = await stands();
        assert.equal(before.applications, 1);
        await whileRefused(app.userData, STARTS, async () => {
          await start.click();
          await shown(dialog.getByText(say("fork.failed")), { timeout: STEP_MS });
        });
        assert.deepEqual(await stands(), before);
        await dialog.getByText(say("fork.failed")).scrollIntoViewIfNeeded();
        await state(page, `${language}-start-failed`);
        // The account of the second model is removed meanwhile.
        await page.evaluate(
          (id) => window.applycalm.removeCodexAccount({ id, holdsDefault: false }),
          WORK.id,
        );
        await start.click();
        await shown(dialog.getByText(say("twoModels.changed")), { timeout: STEP_MS });
        await dialog.getByText(say("twoModels.changed")).scrollIntoViewIfNeeded();
        await state(page, `${language}-start-changed`);
        const listed = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(listed.length, 1);
      } finally {
        await app.close();
      }
    },
  );

  void test(`in ${language}, a form on Ashby has its note`, LIMIT, async () => {
    const turns = turnsOf(language, { form: ON_ASHBY });
    const app = await twoAgents(`two-ashby-${language}`, language, turns, "jobs.ashbyhq.com");
    const { page } = app;
    try {
      await usualSize(page);
      await toFit(page, say, language, { link: FORM, form: ON_ASHBY });
      await namesPage(app, FORM, words.role);
      await picksLuna(page, say, language);
      const dialog = startDialog(page, say);
      await shown(dialog.getByText(say("twoModels.site")));
      await shown(dialog.getByText(say("site.ashby")));
      assert.equal(await dialog.getByText(say("site.boardRisk")).count(), 0);
      await state(page, `${language}-ashby`);
    } finally {
      await app.close();
    }
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
