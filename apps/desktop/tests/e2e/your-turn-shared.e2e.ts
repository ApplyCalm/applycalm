// One answer for the same question of several forms (Your turn): the question comes once, with a tick
// for each employer, a form that asks later joins with no tick, and each form says what came of the
// answer. One the app could not keep it for has a way to try again, and none is lost with it. After
// an answer the next question comes up at its top, and a second press there gives it no answer.
// The AI is the scripted stand-in and every employer is made up.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts your-turn-shared
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { HOLD_MS } from "../../src/renderer/workspace/more-menu.ts";
import { closeForms, stopClock } from "./approval-steps.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith, attachmentShot, importCvs, importTurn } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import {
  asksNotice,
  HARBOUR,
  jobShown,
  LICENCE,
  MAPS,
  NOTICE,
  PAPER,
  QUARRY,
  QUESTIONS,
  refusesToKeep,
  said,
  seedLicence,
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
const CORRECTED = "Two months";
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

type Speaks = Pick<Way, "say" | "language">;
/** The words with a number of `many`, in the language's own form. */
function counted({ say, language }: Speaks, key: string, many: number, more = {}): string {
  const n = new Intl.NumberFormat(language).format(many);
  return say(`${key}_${new Intl.PluralRules(language).select(many)}`, { n, ...more });
}
/** The words about `jobs`, named in the language's own list. */
const namedIn = (way: Speaks, key: string, jobs: readonly { readonly company: string }[]) => {
  const list = new Intl.ListFormat(way.language, { type: "conjunction" });
  const names = list.format(jobs.map(({ company }) => isolated(company)));
  return counted(way, key, jobs.length, { names });
};
const sendWords = (way: Speaks, many: number) => counted(way, "turn.together.send", many);

const answersOf = (page: Page, id: number) =>
  page.evaluate(async (of) => {
    const { runs } = await window.applycalm.getJob(of);
    return runs.flatMap(({ events }) =>
      events.flatMap((event) => {
        if (event.kind !== "answer") return [];
        return ["text" in event ? event.text : null];
      }),
    );
  }, String(id));

/** Waits until the card takes a press again after what came up on it. */
const rested = (page: Page) =>
  until("the card at rest", async () =>
    (await turnPage(page).locator("[data-moved]").count()) === 0 ? true : undefined,
  );

/** The same draft picked again is what the field shows, and the words it took the place of stay. */
async function keepsTyped({ page, say }: Way) {
  const typed = "Six weeks";
  const drafts = card(page).locator("[data-part=drafts] li");
  await field(page, say).fill(typed);
  await drafts.first().getByRole("button").click();
  assert.equal(await field(page, say).inputValue(), "One month");
  assert.equal(await drafts.count(), 3);
  await shown(drafts.last().getByText(typed, { exact: true }));
}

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
  assert.ok(await button(page, say("turn.together.writeFirst")).isDisabled());
  const drafts = card(page).locator("[data-part=drafts] li");
  const both = namedIn(way, "turn.together.draftFor", [HARBOUR, PAPER]);
  await shown(drafts.getByText(both, { exact: true }));
  assert.equal(await drafts.count(), 2);
  await shot("question");
  await rested(page);
  const first = drafts.first();
  await first.getByRole("button").click();
  assert.equal(await field(page, say).inputValue(), "One month");
  await shown(first.getByText(say("turn.together.inUse"), { exact: true }));
  await keepsTyped(way);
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
  const listed = await card(page).locator("[data-part=drafts] li").count();
  await tick(page, ids.paper).click();
  await shown(button(page, sendWords(way, 2)));
  assert.equal(await card(page).locator("[data-part=drafts] li").count(), listed);
  await tick(page, ids.paper).click();
  await shown(button(page, sendWords(way, 3)));
  await shot("later");
  await setPageSize(page, NARROW);
  // The button is in sight in the smallest window too, before the person scrolls to it.
  await turnPage(page).evaluate((list) => list.scrollTo(0, 0));
  const foot = await card(page).locator("[data-part=shared-foot]").boundingBox();
  assert.ok(foot && foot.y + foot.height <= NARROW.height, JSON.stringify(foot));
  await shot("narrow");
  await setPageSize(page, USUAL);
  return maps;
}

const line = (page: Page, words: string) =>
  shown(said(page).getByText(words, { exact: true }), { timeout: STEP_MS });
const failedLine = ({ page, say }: Way, company: string) =>
  line(page, say("turn.said.form.failed", { name: isolated(company) }));

/** Keeps every text the button had, as the answer goes to one form after another. */
const watchesButton = (page: Page) =>
  card(page)
    .locator("[data-part=shared-foot]")
    .evaluate((foot) => {
      const texts: string[] = [];
      new MutationObserver(() => {
        texts.push(foot.querySelector("button")?.textContent ?? "");
        document.body.dataset["told"] = texts.join("|");
      }).observe(foot, { subtree: true, childList: true, characterData: true });
    });

/** The card that came up after an answer stands just under its message and has the focus. */
const cameUp = (page: Page, part: "turn-job" | "shared-question") =>
  shownWhen(
    page,
    ({ part: name }) => {
      const next = document.querySelector(`[data-part=your-turn] [data-part=${String(name)}]`);
      const told = document.querySelector("[data-part=answer-said]");
      if (next === null || told === null) return false;
      const room = next.getBoundingClientRect().top - told.getBoundingClientRect().bottom;
      return room >= 0 && room < 200 && document.activeElement === next;
    },
    { part },
    { timeout: STEP_MS },
  );

/** One press sends to all three. One is not kept, which the page says beside a way to try again. */
async function sendsToAll(way: Way) {
  const { page, say, ids, userData, shot } = way;
  assert.equal(await saves(page, say).getAttribute("aria-checked"), "true", "it is still ticked");
  await refusesToKeep(userData, ids.harbour, true);
  await rested(page);
  await watchesButton(page);
  await button(page, sendWords(way, 3)).click();
  await failedLine(way, HARBOUR.company);
  await line(page, namedIn(way, "turn.said.form.more", [QUARRY]));
  await line(page, namedIn(way, "turn.said.form.goesOn", [PAPER]));
  const told = await page.evaluate(() => document.body.dataset["told"] ?? "");
  const digit = (many: number) => new Intl.NumberFormat(way.language).format(many);
  assert.ok(told.includes(counted(way, "turn.together.sending", 3, { done: digit(1) })), told);
  await shown(said(page).getByText(say("turn.said.form.saved"), { exact: true }));
  assert.deepEqual(await answersOf(page, ids.quarry), [ANSWER]);
  assert.deepEqual(await answersOf(page, ids.paper), [ANSWER]);
  assert.deepEqual(await answersOf(page, ids.harbour), []);
  // The form that has none keeps the shared card, with the words that were sent.
  await cameUp(page, "shared-question");
  assert.equal(await field(page, say).inputValue(), ANSWER);
  assert.equal(await tick(page, ids.harbour).getAttribute("aria-checked"), "true");
  assert.equal(await saves(page, say).getAttribute("aria-checked"), "false", "it is saved");
  await shot("said");
  await refusesToKeep(userData, ids.harbour, false);
}

/** Try again sends what stands on the card now, to that form alone. */
async function triesAgain(way: Way, maps: number) {
  const { page, say, ids } = way;
  const again = (words: string) =>
    said(page).getByRole("button", { name: say(words), exact: true });
  await field(page, say).fill("");
  assert.ok(await again("turn.said.form.writeFirst").isDisabled());
  await field(page, say).fill(CORRECTED);
  await again("run.tryAgain").click();
  await line(page, namedIn(way, "turn.said.form.waits", [HARBOUR]));
  assert.deepEqual(await answersOf(page, ids.harbour), [CORRECTED]);
  assert.deepEqual(await answersOf(page, maps), []);
}

/** From a form's own card, one press asks both at once, with what stood there. No words are lost. */
async function answersTogether(way: Way, maps: number) {
  const { page, say, ids, shot } = way;
  await until("the own card of the last form", async () => {
    const own = page.locator(`[data-part=turn-job][data-application="${maps}"]`);
    if ((await own.count()) === 1) return true;
    await turnPage(page).locator("[data-part=place] button").last().click();
    return undefined;
  });
  const also = jobShown(page).locator("[data-part=also-asked]");
  await shown(also.getByText(counted(way, "turn.together.alsoAsked", 1), { exact: true }));
  await rested(page);
  await also.getByRole("button", { name: say("turn.together.answer"), exact: true }).click();
  await shown(button(page, sendWords(way, 2)), { timeout: STEP_MS });
  assert.equal(await field(page, say).inputValue(), "Two months");
  await shot("together");
  await rested(page);
  const before = card(page).locator("[data-part=drafts] li").filter({ hasText: ANSWER });
  await before.getByRole("button").click();
  assert.equal(await field(page, say).inputValue(), ANSWER);
  await button(page, sendWords(way, 2)).click();
  // The two have one result, so they share a line.
  await line(page, namedIn(way, "turn.said.form.waits", [HARBOUR, MAPS]));
  for (const id of [ids.harbour, maps]) assert.deepEqual(await answersOf(page, id), [ANSWER]);
}

/** What is about one job is asked by its own form alone, and was never part of the answer. */
async function keepsOwn({ page, ids }: Way) {
  await until("the question of its own job", async () => {
    // Between two questions neither stands there, and a press then walks past the next one.
    await rested(page);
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
    // With one at a time, a form that has its answer waits while another is at work.
    const userData = freshFolder(`your-turn-shared-${name}`);
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language, appearance, agentsAtOnce: 1 });
    const { page } = app;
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

void test("a second press leaves the next question with no answer", LIMIT, async () => {
  const ends = join(shots, "next-turn-ends");
  const works = { calls: [], endsWhen: ends, says: "I opened the form." };
  const app = await appWith("your-turn-shared-next", "en", [importTurn("en"), works], "light");
  const { page, userData } = app;
  const say = messagesOf("en");
  const way = { say, language: "en" } as const;
  try {
    await importCvs(page);
    const { harbour, quarry, paper } = await seedLicence(userData);
    await setPageSize(page, NARROW);
    await goTo(page, `#applications/turn/questions/${quarry}`);
    const gives = button(page, sendWords(way, 3));
    await shown(gives, { timeout: STEP_MS });
    await rested(page);
    const box = await gives.boundingBox();
    assert.ok(box);
    const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await stopClock(page);
    await page.mouse.click(...at);
    await shown(card(page).getByText(LICENCE, { exact: true }), { timeout: STEP_MS });
    await cameUp(page, "shared-question");
    // The agent's drafts agree, so the button of the next question is on where the last one was.
    assert.ok(await gives.isEnabled());
    await page.mouse.click(...at);
    await page.clock.runFor(HOLD_MS);
    await rested(page);
    for (const id of [harbour, quarry, paper])
      assert.deepEqual(await answersOf(page, id), ["One month"]);
    const no = card(page).getByRole("button", { name: "No", exact: true });
    const other = card(page).getByRole("textbox", { name: say("question.other") });
    await no.click();
    await other.fill("Only for a scooter");
    await no.scrollIntoViewIfNeeded();
    const stood = await no.boundingBox();
    await no.click();
    await shown(card(page).getByText(say("turn.together.mine"), { exact: true }));
    assert.deepEqual(await no.boundingBox(), stood, "the choice stays under the pointer");
    assert.equal(await other.inputValue(), "", "the field holds nothing beside the choice");
    assert.equal(await no.getAttribute("aria-pressed"), "true");
    await attachmentShot(page, join(shots, "en-light-choice.png"));
    await rested(page);
    await gives.click();
    await until("both answers", async () =>
      (await answersOf(page, quarry)).length === 2 ? true : undefined,
    );
    assert.deepEqual(await answersOf(page, harbour), ["One month", "No"]);
    assert.deepEqual(await answersOf(page, quarry), ["One month", "NO"]);
  } finally {
    writeFileSync(ends, "");
    await app.close();
  }
});

/** The lines of the message, each for the forms with one result. */
const lines = (page: Page) => said(page).locator("[data-kept] [data-kept]");

void test(
  "a second press on Try again is held from the line that came to its place",
  LIMIT,
  async () => {
    const app = await appWith("your-turn-shared-lines", "en", [importTurn("en")], "light");
    const { page, userData } = app;
    const say = messagesOf("en");
    const way = { say, language: "en" } as const;
    try {
      await importCvs(page);
      const { harbour, quarry, paper } = await seedLicence(userData);
      await setPageSize(page, USUAL);
      await goTo(page, `#applications/turn/questions/${harbour}`);
      for (const id of [quarry, paper]) await refusesToKeep(userData, id, true);
      const gives = button(page, sendWords(way, 3));
      await shown(gives, { timeout: STEP_MS });
      await rested(page);
      await gives.click();
      await shown(lines(page).nth(2), { timeout: STEP_MS });
      await rested(page);
      for (const id of [quarry, paper]) await refusesToKeep(userData, id, false);
      const again = lines(page).getByRole("button", { name: say("run.tryAgain"), exact: true });
      const box = await again.first().boundingBox();
      assert.ok(box);
      const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
      await stopClock(page);
      await page.mouse.click(...at);
      // The form joins the line of the first, so the line of the last comes to its place.
      await line(page, namedIn(way, "turn.said.form.more", [HARBOUR, QUARRY]));
      const next = await again.boundingBox();
      assert.ok(
        next && at[1] > next.y && at[1] < next.y + next.height,
        JSON.stringify({ at, next }),
      );
      await page.mouse.click(...at);
      await page.clock.runFor(HOLD_MS);
      assert.deepEqual(await answersOf(page, paper), []);
      // One that is put aside has no card here, so nothing shows what would go to it.
      await page.clock.resume();
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
      await page.evaluate((input) => window.applycalm.setSnoozed(input), {
        application: String(paper),
        until: tomorrow,
      });
      await line(page, say("turn.said.form.aside", { name: isolated(PAPER.company) }));
      assert.equal(await again.count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
