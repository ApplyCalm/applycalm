// Coming back to a saved search, in the real app (ARCHITECTURE §6.6): one press looks again at both
// pages it was read from and says what is new, a no holds under another link of the same job, one
// job on two sites is one row, and a page that could not be read says why. The AI is a scripted
// stand-in, and both lists are made-up pages of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-again
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import {
  fakeTasksFile,
  freshFolder,
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  jobRow,
  judgedTurn,
  type Language,
  listCard,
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
import { until } from "./until.ts";

const EXACT = { exact: true } as const;
const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const LISTS = forms.pageUrl("jobs-daily");
const BOARD = LISTS.replace("127.0.0.1", SITE);
// The app finds two sites here, this one by its number.
const CAREERS = LISTS;
startedSites.push(new URL(BOARD).origin);
const shots = join(import.meta.dirname, "../../dist/e2e/find-again");
mkdirSync(shots, { recursive: true });

const WORDS = {
  en: {
    editor: ["Map Editor", "Kestrel Maps", "Berlin"],
    office: ["Office Manager", "Kestrel Maps", "Vienna"],
    tiles: ["Tile Engineer", "Orchard Lane", "Leeds"],
    ui: ["UI Engineer", "Tallbird Health", "Remote"],
    again: ["Map Editor (m/w/d)", "Kestrel Maps GmbH", "Berlin, Germany"],
    data: ["Data Editor", "Orchard Lane", "Leeds"],
  },
  ar: {
    editor: ["محرّرة خرائط", "خرائط العاصفة", "القاهرة"],
    office: ["مديرة مكتب", "خرائط العاصفة", "الجيزة"],
    tiles: ["مهندسة خرائط", "بستان الحي", "طنطا"],
    ui: ["مهندسة واجهات", "عيادات النخيل", "عن بُعد"],
    again: ["محررة خرائط", "خرائط العاصفة", "القاهرة، مصر"],
    data: ["محرّرة بيانات", "بستان الحي", "طنطا"],
  },
} as const;
type Name = keyof (typeof WORDS)["en"];

const jobsOf = (language: Language, names: readonly Name[]) =>
  names.map((name) => {
    const [title, company, place] = WORDS[language][name];
    const fits = { text: title, quote: title };
    return { title, company, place, verdict: "good" as const, fits, gap: null };
  });
/** The turn that reads those jobs, for a search that names no wish. */
const reads = (language: Language, names: readonly Name[], given: object = {}) => ({
  ...listedTurn(jobsOf(language, names), []),
  ...given,
});
const judges = (language: Language, names: readonly Name[]) => judgedTurn(jobsOf(language, names));

interface Way {
  readonly userData: string;
  readonly app: RunningApp;
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly picture: (name: string) => Promise<unknown>;
}

const main = (page: Page) => page.locator("main");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, ...EXACT });
const titleOf = ({ language }: Way, name: Name) => WORDS[language][name][0];
const isolated = (text: string) => `\u2068${text}\u2069`;
const numbered = ({ say, language }: Way, key: string, many: number) =>
  say(`${key}_${new Intl.PluralRules(language).select(many)}`, { n: String(many) });

const ended = ({ page, say }: Way) =>
  // The card of a reading the person ended has one more.
  shown(button(page, say("findAgain.press")).first(), { timeout: STEP_MS });
const listTabs = (app: RunningApp): readonly Page[] =>
  (app.page.context().browser()?.contexts() ?? [])
    .flatMap((each) => each.pages())
    .filter((each) => each.url().includes("/jobs-daily"));
const turnsBegun = ({ userData }: Way, count: number) =>
  until(`turn ${String(count)}`, () => {
    const begun = existsSync(fakeTasksFile(userData)) ? toldTasks(userData).length : 0;
    return begun >= count ? true : undefined;
  });

/** Has the list on show have its new jobs from its next load on, as on the next day. */
async function tomorrow({ app }: Way): Promise<void> {
  for (const tab of listTabs(app)) await tab.evaluate(() => localStorage.setItem("today", "yes"));
}

/** The first day: both lists are read into one search, each on the person's press. */
async function readsBoth(way: Way): Promise<void> {
  const { page, say, language, picture } = way;
  await openList(page, say, `${BOARD}?board-${language}`);
  await pressAndAgree(page, say);
  await shown(jobRow(page, titleOf(way, "editor")), { timeout: STEP_MS });
  await ended(way);
  await tomorrow(way);
  // One page needs no list of pages.
  assert.equal(await main(page).locator("[data-part=found-pages]").count(), 0);
  await picture("first");
  await openList(page, say, `${CAREERS}?careers-${language}`);
  await pressAndAgree(page, say);
  await shown(jobRow(page, titleOf(way, "tiles")), { timeout: STEP_MS });
  await ended(way);
  assert.equal(await main(page).locator("[data-part=found-page]").count(), 2);
  await tomorrow(way);
}

/** A no moves the job to Left out, can be taken back in two places, and says where it went. */
async function saysNo(way: Way): Promise<void> {
  const { page, say, picture } = way;
  const office = titleOf(way, "office");
  const no = jobRow(page, office).getByRole("button", {
    name: say("findAgain.no", { title: isolated(office) }),
  });
  await no.click();
  const line = main(page).locator("[data-part=just-refused]");
  await shown(line);
  await until("the keys on Undo", async () =>
    (await line
      .getByText(say("findAgain.undo"), EXACT)
      .evaluate((undo) => undo.closest("button") === document.activeElement))
      ? true
      : undefined,
  );
  await picture("said-no");
  await line.getByText(say("findAgain.undo"), EXACT).click();
  await shown(line, { state: "detached" });
  await no.click();
  await shown(line);
  await main(page)
    .getByRole("region", { name: say("findJobs.look.leftOut") })
    .getByRole("button", { expanded: false })
    .click();
  await shown(jobRow(page, office).getByText(say("findAgain.saidNo"), EXACT));
  assert.equal(await jobRow(page, office).getByRole("checkbox").count(), 0);
  await jobRow(page, office).scrollIntoViewIfNeeded();
  await picture("left-out");
}

/** The next day: one press on the start page looks at both lists, while the person is elsewhere. */
async function looksAgain(way: Way, end: string): Promise<void> {
  const { page, say, picture } = way;
  await goTo(page, "#find");
  const row = main(page).getByRole("region", { name: say("findJobs.searches") });
  const again = row.getByRole("button", { name: new RegExp(`^${say("findAgain.press")}`, "u") });
  await shown(again);
  await picture("start");
  await again.click();
  await turnsBegun(way, 5);
  await shown(
    main(page)
      .getByRole("status")
      .filter({ hasText: say("findAgain.lookingPage", { at: "1", of: "2" }) }),
    { timeout: STEP_MS },
  );
  await shown(button(page, say("findJobs.look.stop")));
  await picture("looking");
  await goTo(page, "#find");
  await shown(row.getByText(say("findJobs.atWork")));
  writeFileSync(end, "");
  await shown(row.getByText(numbered(way, "findAgain.waiting", 2), EXACT), { timeout: STEP_MS });
  await shown(again, { timeout: STEP_MS });
  await picture("start-new");
  await row.getByRole("link").first().click();
}

/** What is new comes first, the job of both sites is one row, and the no still holds. */
async function seesNew(way: Way): Promise<void> {
  const { page, say, picture } = way;
  await shown(main(page).getByText(numbered(way, "findAgain.new", 2), EXACT), { timeout: STEP_MS });
  const fresh = main(page)
    .locator("[data-part=found-job]")
    .filter({ has: page.getByText(say("findPages.isNew"), EXACT) });
  assert.equal(await fresh.count(), 2);
  for (const name of ["ui", "data"] as const)
    assert.equal(await fresh.filter({ hasText: titleOf(way, name) }).count(), 1);
  assert.equal(await main(page).locator("[data-part=found-job]").count(), 5);
  const editor = jobRow(page, titleOf(way, "editor"));
  await shown(editor.getByText(say("findAgain.listedOn")));
  for (const site of [BOARD, CAREERS]) await shown(editor.getByText(new URL(site).host, EXACT));
  await picture("new");
  await button(page, say("findPages.seeJobs")).click();
  await editor.scrollIntoViewIfNeeded();
  await picture("two-sites");
  const careers = say("findAgain.openOn", {
    title: isolated(titleOf(way, "editor")),
    site: isolated(new URL(CAREERS).host),
  });
  await editor.getByRole("button", { name: careers, ...EXACT }).click();
  const field = page.getByRole("textbox", { name: say("browser.address") });
  await until("the job on the second site", async () =>
    (await field.inputValue()).includes("careers-3") ? true : undefined,
  );
}

/** Nothing is new, and a site whose yes the person took back says so until they give it again. */
async function findsNothing(way: Way): Promise<void> {
  const { page, say, picture } = way;
  await button(page, say("findAgain.press")).click();
  const none = main(page).getByText(say("findJobs.state.nothingNewTitle"), EXACT);
  await shown(none, { timeout: STEP_MS });
  await shown(main(page).getByText(numbered(way, "findAgain.none", 2)));
  // The card names a next step, so its button stands there, once.
  assert.equal(await button(page, say("findPages.change")).count(), 1);
  await picture("nothing-new");
  await page.evaluate((host) => window.applycalm.forgetSite(host), new URL(CAREERS).host);
  await button(page, say("findAgain.press")).click();
  const row = main(page)
    .locator("[data-part=found-page]")
    .filter({
      hasText: say("findAgain.trouble.needsYes"),
    });
  await shown(row, { timeout: STEP_MS });
  await shown(main(page).getByText(numbered(way, "findAgain.unread", 1)));
  await picture("needs-yes");
  await row
    .getByRole("button", { name: new RegExp(`^${say("findPages.lookAgain")}`, "u") })
    .click();
  const card = listCard(page);
  await shown(card, { timeout: STEP_MS });
  await card.getByRole("button", { name: say("findJobs.site.yes") }).click();
  await shown(row, { state: "detached", timeout: STEP_MS });
  await ended(way);
}

/** A click in the page that is read ends the look, with the pages left and the way on. */
async function takesPage(way: Way): Promise<void> {
  const { app, page, say, picture } = way;
  await button(page, say("findAgain.press")).click();
  await turnsBegun(way, 12);
  const [board] = listTabs(app)
    .filter((tab) => tab.url().startsWith(BOARD))
    .toReversed();
  assert.ok(board);
  await board.locator("h1").click();
  await shown(main(page).getByText(say("findJobs.state.takenTitle"), EXACT), { timeout: STEP_MS });
  await shown(main(page).getByText(numbered(way, "findAgain.remaining", 1), EXACT), {
    timeout: STEP_MS,
  });
  await picture("taken");
  // However often the lists were looked at, each stands in one tab.
  const open = listTabs(app).map((tab) => tab.url());
  assert.equal(open.length, new Set(open).size, open.join(" "));
}

for (const { language, appearance } of [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
] as const)
  void test(
    `in ${language}, the person comes back to a search and sees what is new`,
    LIMIT,
    async () => {
      const userData = freshFolder(`find-again-${language}`);
      const cues = freshFolder(`find-again-${language}-cues`);
      const [end, taken] = [join(cues, "end"), join(cues, "taken")];
      const none = () => reads(language, []);
      scriptTurns(userData, [
        reads(language, ["editor", "office"]),
        judges(language, ["editor", "office"]),
        reads(language, ["tiles"]),
        judges(language, ["tiles"]),
        // The next day.
        reads(language, ["ui", "office"], { endsWhen: end }),
        reads(language, ["again", "data"]),
        judges(language, ["ui", "data"]),
        // Twice more with nothing new, the second time with one site left out, which is then read.
        none(),
        none(),
        none(),
        none(),
        reads(language, [], { endsWhen: taken }),
      ]);
      const app = await startApp(userData, { language, appearance }, { siteHere: SITE });
      const { page } = app;
      const picture = (name: string) =>
        attachmentShot(page, join(shots, `${language}-${appearance}-${name}.png`));
      const way: Way = { userData, app, page, say: messagesOf(language), language, picture };
      try {
        await setPageSize(page, { width: 1280, height: 760 });
        await savePerson(page, language);
        await page.goto("applycalm://app/index.html#find/new");
        await readsBoth(way);
        await saysNo(way);
        await looksAgain(way, end);
        await seesNew(way);
        await findsNothing(way);
        await takesPage(way);
        writeFileSync(taken, "");
        await ended(way);
        await setPageSize(page, { width: 900, height: 760 });
        await picture("narrow");
      } finally {
        writeFileSync(taken, "");
        await app.close();
      }
    },
  );

after(() => {
  neverInFront();
});
