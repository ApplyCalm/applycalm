// The new jobs of followed employers in Find jobs, in the real app (ARCHITECTURE §6.6): the person
// picks whose to compare, reads them in one list, looks again for what is new, meets the same job on a
// job board as one row, follows an employer from a row, and what they refuse or start is so on the
// employers' page too. The AI is a scripted stand-in and every list is made up (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-followed
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { followedBefore, standIn, WORDS } from "./find-followed-steps.ts";
import {
  applicationTurn,
  jobRow,
  judgedTurn,
  type Language,
  listedTurn,
  openList,
  pressAndAgree,
  savePerson,
  scriptTurns,
  SITE,
} from "./find-jobs-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/find-followed");
mkdirSync(shots, { recursive: true });
const WINDOW = { width: 1280, height: 800 };
const EXACT = { exact: true } as const;
/** Each job is where the person looks for one, and says nothing of the role and the pay. */
const HOLDS = ["unknown", "yes", "unknown"] as const;

interface Way {
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly systems: Awaited<ReturnType<typeof standIn>>;
  readonly userData: string;
  readonly picture: (name: string) => Promise<unknown>;
}

const isolated = (text: string) => `\u2068${text}\u2069`;
const main = (page: Page) => page.locator("main");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, ...EXACT });
const inDialog = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, ...EXACT });
const numbered = ({ say, language }: Way, key: string, many: number) =>
  say(`${key}_${new Intl.PluralRules(language).select(many)}`, { n: String(many) });

/** The turns of the AI: the two of each comparison, those of the board's page, and an application. */
function turnsFor(language: Language) {
  const { editor, office, planner, keeper, painter } = WORDS[language];
  const { kestrel, orchard, millpond, needs, german } = WORDS[language];
  const rows = {
    editor: {
      ...editor,
      company: kestrel,
      facts: [{ ...german, kind: "must" as const }],
      verdict: "good" as const,
      fits: { text: needs, quote: needs },
      gap: { text: german.label, quote: german.quote },
    },
    office: {
      ...office,
      company: kestrel,
      verdict: "look" as const,
      fits: null,
      gap: null,
    },
    planner: {
      ...planner,
      company: orchard,
      verdict: "good" as const,
      fits: { text: planner.title, quote: planner.title },
      gap: null,
    },
    keeper: {
      ...keeper,
      company: orchard,
      verdict: "good" as const,
      fits: { text: keeper.title, quote: keeper.title },
      gap: null,
    },
    painter: {
      ...painter,
      company: millpond,
      verdict: "good" as const,
      fits: { text: painter.title, quote: painter.title },
      gap: null,
    },
  };
  const onBoard = [{ ...editor, company: kestrel }, rows.painter];
  return [
    listedTurn([rows.office, rows.editor], HOLDS, [german.label]),
    judgedTurn([rows.office, rows.editor]),
    listedTurn([rows.planner], HOLDS),
    judgedTurn([rows.planner]),
    listedTurn(onBoard, HOLDS),
    judgedTurn([rows.painter]),
    // The board has nothing new, and then the last job of an employer comes.
    listedTurn(onBoard, HOLDS),
    listedTurn([rows.keeper], HOLDS),
    judgedTurn([rows.keeper]),
    applicationTurn("https://jobs.example.com/apply", rows.editor),
  ];
}

/** The start says how many new jobs wait, and the question whose to compare and who gets them. */
async function asks(way: Way) {
  const { page, say, language, picture } = way;
  await goTo(page, "#find");
  await shown(main(page).getByText(numbered(way, "findFollowed.toCompare", 3)), {
    timeout: STEP_MS,
  });
  await picture("start");
  await button(page, say("findFollowed.press")).click();
  await shown(inDialog(page, numbered(way, "findFollowed.compare", 3)));
  await shown(page.getByRole("dialog").getByText(/OpenAI/u));
  await picture("question");
  await page.getByRole("dialog").getByText(WORDS[language].orchard, EXACT).click();
  await inDialog(page, numbered(way, "findFollowed.compare", 2)).click();
}

/** Both jobs of the one employer stand in the list with why they fit, and the other's waits. */
async function compared(way: Way) {
  const { page, say, language, systems, userData, picture } = way;
  const { editor, office, needs, german, planner } = WORDS[language];
  await shown(main(page).getByText(numbered(way, "findFollowed.wait", 1), EXACT), {
    timeout: STEP_MS,
  });
  await shown(jobRow(page, editor.title).getByText(needs, EXACT));
  await shown(jobRow(page, office.title));
  await shown(main(page).getByRole("heading", { name: say("findFollowed.listName") }));
  await shown(main(page).getByText(numbered(way, "findFollowed.found", 2), EXACT));
  const line = page.locator("[data-part=looked-again]");
  await shown(line.getByRole("button", { name: say("findPages.seeJobs") }));
  await picture("list");
  const [reading = "", judging = ""] = toldTasks(userData);
  assert.ok(reading.includes(german.quote) && judging.includes(german.quote));
  assert.ok(!reading.includes(planner.title) && !/Lumen|لومن/u.test(reading));
  // The app asked for each list once as it started, and no press asked for more.
  assert.equal(systems.lists.length, 2);
}

const onPage = (page: Page, title: string) =>
  main(page).getByRole("listitem").filter({ hasText: title });

/** A no in the list and a dismissal on the employers' page are one thing, and so is the undo. */
async function refuses({ page, say, language }: Way) {
  const { office, editor } = WORDS[language];
  const list = new URL(page.url()).hash;
  const named = { title: isolated(office.title) };
  await jobRow(page, office.title)
    .getByRole("button", { name: say("findAgain.no", named) })
    .click();
  await shown(page.locator("[data-part=just-refused]"));
  await goTo(page, "#applications/employers");
  await shown(onPage(page, editor.title));
  assert.equal(await onPage(page, office.title).count(), 0);
  await goTo(page, list);
  await main(page)
    .getByRole("button", { name: say("findJobs.look.leftOut") })
    .click();
  await jobRow(page, office.title)
    .getByRole("button", { name: say("findAgain.undoNamed", named) })
    .click();
  await goTo(page, "#applications/employers");
  const dismiss = say("employers.dismissNamed", named);
  await onPage(page, office.title).getByRole("button", { name: dismiss }).click();
  await shown(onPage(page, office.title), { state: "detached" });
  await goTo(page, list);
  await main(page)
    .getByRole("button", { name: say("findJobs.look.leftOut") })
    .click();
  await shown(jobRow(page, office.title).getByText(say("findAgain.saidNo"), EXACT));
}

/** The press for more asks for the rest, and only the new job is marked. */
async function looksAgain(way: Way) {
  const { page, say, language, picture } = way;
  const { planner, editor } = WORDS[language];
  await button(page, say("findFollowed.pressNew")).click();
  await inDialog(page, numbered(way, "findFollowed.compare", 1)).click();
  const isNew = say("findPages.isNew");
  await shown(jobRow(page, planner.title).getByText(isNew, EXACT), { timeout: STEP_MS });
  assert.equal(await jobRow(page, editor.title).getByText(isNew, EXACT).count(), 0);
  await shown(button(page, say("findFollowed.pressNew")), { timeout: STEP_MS });
  await shown(main(page).getByText(numbered(way, "findAgain.new", 1), EXACT));
  await picture("again");
  await button(page, say("findFollowed.pressNew")).click();
  await shown(page.getByRole("heading", { name: say("findFollowed.titleNone") }));
  await shown(page.getByRole("dialog").getByText(say("findFollowed.none")));
  await picture("nothing-new");
  await inDialog(page, say("findFollowed.close")).click();
}

/** The board's job of the same employer joins its row, and the other's employer is followed. */
async function follows({ page, say, language, systems, picture }: Way) {
  const { editor, painter, millpond } = WORDS[language];
  await openList(page, say, systems.board);
  await pressAndAgree(page, say);
  const row = jobRow(page, painter.title);
  await shown(row.getByText(say("findPages.isNew"), EXACT), { timeout: STEP_MS });
  await shown(jobRow(page, editor.title).getByText(say("findAgain.listedOn"), EXACT));
  const follow = row.getByRole("button", {
    name: say("findFollowed.follow", { name: isolated(millpond) }),
  });
  await shown(button(page, say("findAgain.press")), { timeout: STEP_MS });
  // A second quick press says nothing else.
  await follow.dblclick();
  const line = page.locator("[data-part=just-followed]");
  await shown(line);
  await shown(follow, { state: "detached" });
  await picture("followed");
  const kept = () =>
    page.evaluate(async () => (await window.applycalm.listFollowed()).map(({ name }) => name));
  assert.ok((await kept()).includes(millpond));
  await shown(line.getByRole("link", { name: say("employers.title") }));
  await line.getByRole("button", { name: /./u }).first().dblclick();
  await shown(follow);
  assert.equal(await main(page).getByText(say("findJobs.look.saveFailed")).count(), 0);
  // The line's button went, so the keys stand on the job's row.
  assert.ok(await row.evaluate((element) => element.contains(document.activeElement)));
  assert.ok(!(await kept()).includes(millpond));
}

/** With a page in the list too, one press looks there and compares, or looks there alone. */
async function looksAtPages(way: Way) {
  const { page, say, language, picture } = way;
  const { orchard, keeper, painter } = WORDS[language];
  await page.evaluate(async (name) => {
    const employer = (await window.applycalm.listFollowed()).find((each) => each.name === name);
    if (employer === undefined) throw new Error("The employer is not followed.");
    await window.applycalm.changeFollowedWords({ employer: employer.id, words: "" });
  }, orchard);
  await shown(main(page).getByText(numbered(way, "findFollowed.wait", 1), EXACT));
  // The start asks the same.
  const list = new URL(page.url()).hash;
  await goTo(page, "#find");
  const named = { name: isolated(say("findFollowed.listName")) };
  await button(page, say("findAgain.pressNamed", named)).click();
  await shown(inDialog(page, numbered(way, "findFollowed.compare", 1)));
  await inDialog(page, say("findJobs.site.no")).click();
  await goTo(page, list);
  await button(page, say("findAgain.press")).click();
  const dialog = page.getByRole("dialog");
  await shown(dialog.getByText(say("findFollowed.pagesToo"), EXACT));
  assert.equal(await dialog.getByText(say("findFollowed.noPage")).count(), 0);
  await dialog.getByText(orchard, EXACT).click();
  await shown(inDialog(page, say("findFollowed.lookAlone")));
  await picture("pages-alone");
  await dialog.getByText(orchard, EXACT).click();
  await inDialog(page, numbered(way, "findFollowed.compare", 1)).click();
  const isNew = say("findPages.isNew");
  await shown(jobRow(page, keeper.title).getByText(isNew, EXACT), { timeout: STEP_MS });
  await shown(main(page).getByText(numbered(way, "findAgain.new", 1), EXACT), { timeout: STEP_MS });
  assert.equal(await jobRow(page, painter.title).getByText(isNew, EXACT).count(), 0);
  await shown(page.locator("[data-part=followed-wait]"), { state: "detached" });
  await picture("with-pages");
}

/** A job started in the list leaves the employers' page. */
async function starts(way: Way) {
  const { page, say, language } = way;
  const { editor, planner } = WORDS[language];
  await jobRow(page, editor.title).getByRole("checkbox").click();
  await button(page, numbered(way, "findJobs.look.prepare", 1)).click();
  await inDialog(page, say("findJobs.start.yes")).click();
  await shown(page.locator("[data-part=begun]"), { timeout: STEP_MS });
  await goTo(page, "#applications/employers");
  await shown(onPage(page, planner.title));
  assert.equal(await onPage(page, editor.title).count(), 0);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} ${appearance}, new jobs of followed employers are compared, refused and started`,
    LIMIT,
    async () => {
      const userData = freshFolder(`find-followed-${language}`);
      const systems = await standIn(language);
      await followedBefore(userData, language);
      scriptTurns(userData, turnsFor(language));
      const cue = { APPLYCALM_JOB_SYSTEMS: systems.origin, siteHere: SITE };
      const app = await startApp(userData, { language, appearance }, cue);
      const { page } = app;
      const picture = (name: string) =>
        attachmentShot(page, join(shots, `${language}-${appearance}-${name}.png`));
      const way = { page, say: messagesOf(language), language, systems, userData, picture };
      try {
        await setPageSize(page, WINDOW);
        await savePerson(page, language);
        await asks(way);
        await compared(way);
        await refuses(way);
        await looksAgain(way);
        await follows(way);
        await looksAtPages(way);
        await starts(way);
      } catch (error) {
        await picture("failed");
        throw error;
      } finally {
        await app.close();
        systems.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
