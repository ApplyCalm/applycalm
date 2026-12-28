// One answer for the same question of several forms (Your turn): the question comes once, with a tick
// for each employer, a form that asks later joins with no tick, and each form says what came of the
// answer. One the app could not keep it for has a way to try again, and none is lost with it.
// The AI is the scripted stand-in and every employer is made up.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts your-turn-shared
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { closeForms } from "./approval-steps.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot, importCvs, importTurn } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import {
  asksNotice,
  HARBOUR,
  jobShown,
  MAPS,
  NOTICE,
  PAPER,
  QUARRY,
  QUESTIONS,
  refusesToKeep,
  said,
  seedNotice,
  turnPage,
} from "./turn-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
after(closeForms);
const shots = join(import.meta.dirname, "../../dist/e2e/your-turn-shared");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const ANSWER = "One month, counted from the end of a month";
const NARROW = { width: 960, height: 640 };
const USUAL = { width: 1280, height: 900 };

interface Way {
  readonly page: Page;
  readonly userData: string;
  readonly say: Say;
  readonly language: "en" | "ar";
  readonly ids: Awaited<ReturnType<typeof seedNotice>>;
  readonly shot: (name: string) => Promise<unknown>;
}

const isolated = (text: string) => `\u2068${text}\u2069`;
const card = (page: Page) => turnPage(page).locator("[data-part=shared-question]");
const form = (page: Page, id: number) => card(page).locator(`li[data-application="${id}"]`);
const tick = (page: Page, id: number) => form(page, id).getByRole("checkbox");
const field = (page: Page, say: Say) =>
  card(page).getByRole("textbox", { name: say("question.answer") });
const saves = (page: Page, say: Say) =>
  card(page).getByRole("checkbox", { name: say("question.save") });
const button = (page: Page, name: string) => card(page).getByRole("button", { name, exact: true });

/** The words with a number of `many`, in the language's own form. */
function counted({ say, language }: Way, key: string, many: number): string {
  const n = new Intl.NumberFormat(language).format(many);
  return say(`${key}_${new Intl.PluralRules(language).select(many)}`, { n });
}
const sendWords = (way: Way, many: number) => counted(way, "turn.together.send", many);

const answersOf = (page: Page, id: number) =>
  page.evaluate(async (of) => {
    const { runs } = await window.applycalm.getJob(of);
    return runs.flatMap(({ events }) =>
      events.flatMap((event) => (event.kind === "answer" ? [event.text] : [])),
    );
  }, String(id));

/** Waits until the card takes a press again after what came up on it. */
const rested = (page: Page) =>
  until("the card at rest", async () =>
    (await turnPage(page).locator("[data-moved]").count()) === 0 ? true : undefined,
  );

/** The question comes once for three forms, and no draft is in the field while they differ. */
async function asksOnce(way: Way) {
  const { page, say, ids, shot } = way;
  await goTo(page, `#applications/turn/questions/${ids.quarry}`);
  const title = counted(way, "turn.together.title", 3);
  await shown(card(page).getByText(title, { exact: true }), { timeout: STEP_MS });
  assert.equal(await card(page).getByText(NOTICE, { exact: false }).count(), 1);
  for (const id of [ids.harbour, ids.quarry, ids.paper])
    assert.equal(await tick(page, id).getAttribute("aria-checked"), "true");
  assert.equal(await field(page, say).inputValue(), "");
  assert.ok(await button(page, sendWords(way, 3)).isDisabled());
  const both = new Intl.ListFormat(way.language, { type: "conjunction" }).format(
    [HARBOUR, PAPER].map(({ company }) => isolated(company)),
  );
  const drafts = card(page).locator("[data-part=drafts] li");
  await shown(drafts.getByText(say("turn.together.draftFor", { name: both }), { exact: true }));
  assert.equal(await drafts.count(), 2);
  await shot("question");
  await rested(page);
  await drafts
    .first()
    .getByRole("button", { name: say("turn.together.use") })
    .click();
  assert.equal(await field(page, say).inputValue(), "One month");
  await field(page, say).fill(ANSWER);
  await rested(page);
  await saves(page, say).click();
  assert.equal(await saves(page, say).getAttribute("aria-checked"), "true");
}

/** A form that asks later joins with no tick. The words, the button and the ticks stay as they were. */
async function comesLater(way: Way) {
  const { page, say, ids, userData, shot } = way;
  const maps = await asksNotice(userData);
  // The app hears of what another connection wrote once something of an application changes.
  await page.evaluate((input) => window.applycalm.renameApplication(input), {
    application: String(ids.harbour),
    name: HARBOUR.role,
  });
  await shown(form(page, maps).getByText(say("turn.together.since"), { exact: true }), {
    timeout: STEP_MS,
  });
  assert.equal(await tick(page, maps).getAttribute("aria-checked"), "false");
  assert.equal(await field(page, say).inputValue(), ANSWER);
  await rested(page);
  await tick(page, ids.paper).click();
  await shown(button(page, sendWords(way, 2)));
  await tick(page, ids.paper).click();
  await shown(button(page, sendWords(way, 3)));
  await shot("later");
  await setPageSize(page, NARROW);
  await shown(button(page, sendWords(way, 3)));
  await shot("narrow");
  await setPageSize(page, USUAL);
  return maps;
}

const line = ({ page, say }: Way, key: string, company: string) =>
  shown(said(page).getByText(say(key, { name: isolated(company) }), { exact: true }), {
    timeout: STEP_MS,
  });

/** One press sends to all three. One is not kept, which the page says beside a way to try again. */
async function sendsToAll(way: Way) {
  const { page, say, ids, userData, shot } = way;
  assert.equal(await saves(page, say).getAttribute("aria-checked"), "true", "it is still ticked");
  await refusesToKeep(userData, ids.harbour, true);
  await rested(page);
  await button(page, sendWords(way, 3)).click();
  await line(way, "turn.said.form.failed", HARBOUR.company);
  await line(way, "turn.said.form.more", QUARRY.company);
  await line(way, "turn.said.form.goesOn", PAPER.company);
  await shown(said(page).getByText(say("turn.said.form.saved"), { exact: true }));
  assert.deepEqual(await answersOf(page, ids.quarry), [ANSWER]);
  assert.deepEqual(await answersOf(page, ids.paper), [ANSWER]);
  assert.deepEqual(await answersOf(page, ids.harbour), []);
  // The form that has none keeps the question for itself, with the words that were sent.
  await shown(jobShown(page).getByText(NOTICE), { timeout: STEP_MS });
  assert.equal(await jobShown(page).getAttribute("data-application"), String(ids.harbour));
  const own = jobShown(page).getByRole("textbox", { name: say("question.answer") });
  assert.equal(await own.inputValue(), ANSWER);
  await shot("said");
  await refusesToKeep(userData, ids.harbour, false);
}

/** Try again sends the same answer to that form alone. */
async function triesAgain(way: Way, maps: number) {
  const { page, say, ids } = way;
  await said(page)
    .getByRole("button", { name: say("run.tryAgain"), exact: true })
    .click();
  await line(way, "turn.said.form.waits", HARBOUR.company);
  assert.deepEqual(await answersOf(page, ids.harbour), [ANSWER]);
  assert.deepEqual(await answersOf(page, maps), []);
}

/** From the form's own card, one press asks both again at once, with what was written there. */
async function answersTogether(way: Way, maps: number) {
  const { page, say, ids, shot } = way;
  const also = jobShown(page).locator("[data-part=also-asked]");
  await shown(also.getByText(counted(way, "turn.together.alsoAsked", 1), { exact: true }));
  await rested(page);
  await also.getByRole("button", { name: say("turn.together.answer"), exact: true }).click();
  await shown(button(page, sendWords(way, 2)), { timeout: STEP_MS });
  assert.equal(await field(page, say).inputValue(), ANSWER);
  // Their own words are not told as the agent's.
  const yours = say("turn.together.yoursFor", { name: isolated(HARBOUR.company) });
  await shown(card(page).getByText(yours, { exact: true }));
  await shot("together");
  await rested(page);
  await button(page, sendWords(way, 2)).click();
  await line(way, "turn.said.form.waits", HARBOUR.company);
  await line(way, "turn.said.form.waits", MAPS.company);
  for (const id of [ids.harbour, maps]) assert.deepEqual(await answersOf(page, id), [ANSWER]);
}

/** What is about one job is asked by its own form alone, and was never part of the answer. */
async function keepsOwn({ page, ids }: Way) {
  await until("the question of its own job", async () => {
    const own = turnPage(page).getByText(QUESTIONS[QUARRY.company] ?? "", { exact: true });
    if ((await own.count()) === 1) return true;
    await turnPage(page).locator("[data-part=place] button").last().click();
    return undefined;
  });
  assert.equal(await jobShown(page).getAttribute("data-application"), String(ids.quarry));
  const saved = await page.evaluate(() => window.applycalm.listSavedAnswers());
  assert.deepEqual(
    saved.map(({ answer }) => answer),
    [ANSWER],
  );
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`in ${language} and ${appearance}, one answer goes to every form`, LIMIT, async () => {
    const name = `${language}-${appearance}`;
    const ends = join(shots, `${name}-turn-ends`);
    const works = { calls: [], endsWhen: ends, says: "I opened the form." };
    const turns = [importTurn(language), works];
    const app = await appWith(`your-turn-shared-${name}`, language, turns, appearance);
    const { page, userData } = app;
    try {
      // The seeded applications go out with the first of these.
      await importCvs(page);
      const ids = await seedNotice(userData);
      await setPageSize(page, USUAL);
      const shot = (part: string) => attachmentShot(page, join(shots, `${name}-${part}.png`));
      const way: Way = { page, userData, say: messagesOf(language), language, ids, shot };
      await asksOnce(way);
      const maps = await comesLater(way);
      await sendsToAll(way);
      await (language === "en" ? triesAgain : answersTogether)(way, maps);
      await keepsOwn(way);
    } finally {
      writeFileSync(ends, "");
      await app.close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
