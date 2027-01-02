// A list of jobs that goes on, in the real app (ARCHITECTURE §6.6): ApplyCalm presses the page's
// Load more or opens its next page, up to 40 jobs for each press of the person, and stops as they
// use the page. The AI is a scripted stand-in, and the list is a made-up page of this computer
// (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-more
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { tabsAt } from "./fill-steps.ts";
import {
  applicationTurn,
  findHere,
  jobRow,
  judgedTurn,
  type Language,
  listCard,
  listedTurn,
  openList,
  savePerson,
  scriptTurns,
  SITE,
} from "./find-jobs-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, siteCard, turnsBegun } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { copiesAndZooms, MAIN, notes } from "./page-keys-steps.ts";
import { newWorkspace, opens } from "./profile-steps.ts";
import { until } from "./until.ts";

const EXACT = { exact: true } as const;
// The test that presses keys starts Electron's own app.
const neverInFront = [watchFront(), watchFront("com.github.Electron")];
const forms = await startFormServer();
after(() => forms.close());
const LIST = forms.pageUrl("jobs-more").replace("127.0.0.1", SITE);
startedSites.push(new URL(LIST).origin);
const shots = join(import.meta.dirname, "../../dist/e2e/find-more");
mkdirSync(shots, { recursive: true });

const WORDS = {
  en: { job: "Map Editor", company: "Kestrel Maps", place: "Vienna", quote: "You edit our maps." },
  ar: { job: "محرّر خرائط", company: "خرائط العاصفة", place: "القاهرة", quote: "تحرّر خرائطنا." },
};
const titleOf = (language: Language, at: number) => `${WORDS[language].job} ${String(at)}`;

/** What the AI says of each wish of the saved person, which a search with no words of its own has. */
const WISHED = ["unknown", "unknown", "unknown"] as const;

interface Part {
  readonly from: number;
  readonly to: number;
  /** The number of its first link. A page that grows keeps counting, and a new page starts at 1. */
  readonly link?: number;
  readonly wishes?: typeof WISHED;
}

const jobsOf = (language: Language, { from, to }: Part) =>
  Array.from({ length: to - from + 1 }, (_, at) => {
    const { company, place, quote } = WORDS[language];
    const fits = { text: quote, quote };
    const title = titleOf(language, from + at);
    return { title, company, place, verdict: "look" as const, fits, gap: null };
  });

/** The turn that reads the jobs of `part`, held until the file `endsWhen` stands, if it names one. */
function partTurn(language: Language, part: Part, endsWhen?: string) {
  const { calls } = listedTurn(jobsOf(language, part), part.wishes ?? []);
  const from = (part.link ?? part.from) - 1;
  const linked = calls.map(({ name, arguments: given }) => {
    const jobs = given.jobs.map((job) => ({ ...job, link: job.link + from }));
    return { name, arguments: { ...given, jobs } };
  });
  return { calls: linked, ...(endsWhen === undefined ? {} : { endsWhen }) };
}
const judged = (language: Language, part: Part) => judgedTurn(jobsOf(language, part));

interface Way {
  readonly userData: string;
  readonly app: RunningApp;
  readonly page: Page;
  readonly say: Say;
  readonly picture: (name: string) => Promise<unknown>;
}

const main = (page: Page) => page.locator("main");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, ...EXACT });

/** Opens the list of `asks`, has it read, and says yes to its site. */
async function reads({ page, say, picture }: Way, asks: string): Promise<void> {
  await openList(page, say, `${LIST}?${asks}`);
  await findHere(page, say).click();
  const yes = listCard(page).getByRole("button", { name: say("findJobs.site.yes") });
  await shown(yes, { timeout: STEP_MS });
  await picture("site");
  await yes.click();
}

/** The tab with the list, whatever its address says of it now. */
function listTab(app: RunningApp): Page {
  const pages = app.page.context().browser()?.contexts() ?? [];
  const tab = pages.flatMap((each) => each.pages()).find((page) => page.url().startsWith(LIST));
  assert.ok(tab !== undefined, "no tab shows the list");
  return tab;
}
/** How many new jobs the head says there are by now. */
const soFar = ({ say }: Way, n: string) => say("findJobs.look.soFar", { n, max: "40" });
const rowsOnPage = (app: RunningApp): Promise<number> => listTab(app).locator("main li").count();
const rows = (page: Page): Promise<number> => main(page).locator("[data-part=found-job]").count();

const ended = ({ page, say }: Way) =>
  shown(button(page, say("findJobs.look.stop")), { state: "detached", timeout: STEP_MS });

/** What a person sees while a later part of the list is read: what it does, how far it is, and Stop. */
async function goesOn(way: Way, does: "readingMore" | "readingNext", jobs: string) {
  const { page, say } = way;
  const says = say(`findJobs.look.${does}`, { site: `\u2068${new URL(LIST).host}\u2069` });
  const status = main(page).getByRole("status").filter({ hasText: says });
  await shown(status, { timeout: STEP_MS });
  await shown(main(page).getByText(soFar(way, jobs), EXACT));
  await shown(main(page).getByText(say("findJobs.look.whileReading")));
  await shown(button(page, say("findJobs.look.stop")));
}

/** Runs `steps` in an app whose AI gives `turns`, with a saved person and an open window. */
async function inApp(
  name: string,
  { language, turns, keys }: { language: Language; turns: readonly object[]; keys?: typeof MAIN },
  steps: (way: Way) => Promise<void>,
): Promise<void> {
  const userData = freshFolder(`find-more-${name}`);
  scriptTurns(userData, turns);
  const appearance = language === "en" ? "light" : "dark";
  const app = await startApp(userData, { language, appearance }, { ...keys, siteHere: SITE });
  const { page } = app;
  const picture = (shot: string) => attachmentShot(page, join(shots, `${name}-${shot}.png`));
  try {
    await setPageSize(page, { width: 1280, height: 760 });
    await savePerson(page, language);
    await page.goto("applycalm://app/index.html#find/new");
    await steps({ userData, app, page, say: messagesOf(language), picture });
  } finally {
    await app.close();
  }
}

const cue = (name: string) => join(freshFolder(`find-more-${name}-cue`), "end");

void test("Load more is pressed until the list ends", LIMIT, async () => {
  const end = cue("load");
  const turns = [
    partTurn("en", { from: 1, to: 3 }),
    partTurn("en", { from: 4, to: 6 }, end),
    partTurn("en", { from: 7, to: 7 }),
    judged("en", { from: 1, to: 7 }),
  ];
  await inApp("load-en", { language: "en", turns, keys: MAIN }, async (way) => {
    const { app, page, say, picture } = way;
    await reads(way, "way=load&each=3&total=7&waits=2");
    // The site first says that it loads, which is no sign that its list ends.
    const tab = () => listTab(app);
    await until("press on Load more", async () =>
      (await tab().locator("button:disabled").count()) === 1 ? true : undefined,
    );
    await goesOn(way, "readingMore", "3");
    await tab().evaluate(() => document.dispatchEvent(new Event("rows")));
    await turnsBegun(way, 2);
    // One press at a time: the next waits until this part is read.
    assert.equal(await rowsOnPage(app), 6);
    await picture("reading");
    // A copy is no use of the page, so the reading goes on.
    await notes(tab());
    await copiesAndZooms(tab());
    writeFileSync(end, "");
    await shown(jobRow(page, titleOf("en", 7)), { timeout: STEP_MS });
    await ended(way);
    assert.deepEqual([await rows(page), await rowsOnPage(app)], [7, 7]);
    await shown(main(page).getByText(say("findJobs.look.listEnds"), EXACT));
    assert.equal(await button(page, say("findJobs.look.readOn", { max: "40" })).count(), 0);
    await main(page).getByText(say("findJobs.look.listEnds"), EXACT).scrollIntoViewIfNeeded();
    await picture("end");
  });
});

void test("the link to the next page is opened, in Arabic too", LIMIT, async () => {
  const end = cue("next");
  const turns = [
    partTurn("ar", { from: 1, to: 3 }),
    partTurn("ar", { from: 4, to: 5, link: 1 }, end),
    judged("ar", { from: 1, to: 5 }),
  ];
  await inApp("next-ar", { language: "ar", turns }, async (way) => {
    const { app, page, say, picture } = way;
    await reads(way, "way=next&each=3&total=5&lang=ar");
    await turnsBegun(way, 2);
    await goesOn(way, "readingNext", "3");
    assert.equal(new URL(listTab(app).url()).searchParams.get("page"), "2");
    await picture("reading");
    writeFileSync(end, "");
    await shown(jobRow(page, titleOf("ar", 5)), { timeout: STEP_MS });
    await ended(way);
    assert.equal(await rows(page), 5);
    await main(page).getByText(say("findJobs.look.listEnds"), EXACT).scrollIntoViewIfNeeded();
    await picture("end");
  });
});

for (const language of ["en", "ar"] as const)
  void test(`in ${language}, it stops at 40 jobs and reads on after a press`, LIMIT, async () => {
    const turns = [
      partTurn(language, { from: 1, to: 20 }),
      partTurn(language, { from: 21, to: 40 }),
      judged(language, { from: 1, to: 40 }),
      // In English the page is loaded anew and shows its first 20 jobs, and the list has all 40.
      ...(language === "en" ? [partTurn(language, { from: 41, to: 40 })] : []),
      partTurn(language, { from: 41, to: 46 }),
      judged(language, { from: 41, to: 46 }),
    ];
    await inApp(`forty-${language}`, { language, turns }, async (way) => {
      const { app, page, say, picture } = way;
      await reads(way, `way=load&each=20&total=46&lang=${language}`);
      const more = button(page, say("findJobs.look.readOn", { max: "40" }));
      await shown(more, { timeout: STEP_MS });
      await ended(way);
      await shown(main(page).getByText(say("findJobs.look.mayGoOn"), EXACT));
      // Nothing more is shown before the person's press.
      assert.deepEqual([await rows(page), await rowsOnPage(app)], [40, 40]);
      await more.scrollIntoViewIfNeeded();
      await picture("stopped");
      if (language === "en") {
        await listTab(app).reload();
        assert.equal(await rowsOnPage(app), 20);
      }
      await more.click();
      await shown(jobRow(page, titleOf(language, 46)), { timeout: STEP_MS });
      await ended(way);
      assert.deepEqual([await rows(page), await rowsOnPage(app)], [46, 46]);
      await shown(main(page).getByText(say("findJobs.look.listEnds"), EXACT));
      // The site was agreed to once.
      assert.equal(await listCard(page).count(), 0);
    });
  });

for (const language of ["en", "ar"] as const)
  void test(`in ${language}, a click in the page ends the reading`, LIMIT, async () => {
    const end = cue(`taken-${language}`);
    const turns = [
      partTurn(language, { from: 1, to: 3 }),
      partTurn(language, { from: 4, to: 6 }, end),
      judged(language, { from: 1, to: 6 }),
    ];
    await inApp(`taken-${language}`, { language, turns }, async (way) => {
      const { app, page, say, picture } = way;
      await reads(way, `way=load&each=3&total=30&lang=${language}`);
      await turnsBegun(way, 2);
      await goesOn(way, "readingMore", "3");
      await listTab(app).locator("h1").click();
      // It says so at once, though the AI still sorts what was read before.
      const notice = main(page).getByText(say("findJobs.state.takenTitle"), EXACT);
      await shown(notice, { timeout: STEP_MS });
      await shown(main(page).getByText(say("findJobs.look.finishing"), EXACT));
      await shown(main(page).getByText(say("findJobs.state.onceSorted"), EXACT));
      // The browser's bar says that the jobs are compared, and offers no press before that is done.
      assert.ok(await button(page, say("findJobs.here.comparing")).isDisabled());
      assert.equal(await inNotice(way, "taken").getByRole("button").count(), 0);
      await picture("at-once");
      writeFileSync(end, "");
      await shown(jobRow(page, titleOf(language, 6)), { timeout: STEP_MS });
      await ended(way);
      await shown(notice);
      await shown(inNotice(way, "taken").getByRole("button", { name: say("findJobs.here.press") }));
      assert.deepEqual([await rows(page), await rowsOnPage(app)], [6, 6]);
      await picture("kept");
    });
  });

type Early = "taken" | "byHand" | "away" | "signIn" | "empty";
/** The notice over the jobs that says why the reading stopped. */
const inNotice = ({ page, say }: Way, why: Early) =>
  main(page)
    .getByRole("alert")
    .filter({ hasText: say(`findJobs.state.${why}Title`) });

/** Waits until the reading ended early for the reason `why`, with `jobs` in the list. */
async function stops(way: Way, why: Early, jobs: number): Promise<void> {
  const { page, picture } = way;
  await shown(inNotice(way, why), { timeout: STEP_MS });
  await ended(way);
  assert.equal(await rows(page), jobs);
  await picture(why);
}

for (const language of ["en", "ar"] as const)
  void test(`in ${language}, a list that can't be read on says why`, LIMIT, async () => {
    const end = cue(`stops-${language}`);
    const first = { from: 1, to: 3 };
    const turns = [
      partTurn(language, first),
      judged(language, first),
      partTurn(language, { from: 4, to: 5, link: 1 }),
      judged(language, { from: 4, to: 5 }),
      partTurn(language, first, end),
      judged(language, first),
      partTurn(language, first),
      judged(language, first),
    ];
    await inApp(`stops-${language}`, { language, turns }, async (way) => {
      const { app, page, say, picture } = way;
      const lists = (asks: string) =>
        openList(page, say, `${LIST}?each=3&total=5&lang=${language}&${asks}`);
      await reads(way, `each=3&total=5&lang=${language}&way=script`);
      await stops(way, "byHand", 3);
      // They press the site's own link, and Find jobs here reads on.
      await listTab(app).locator("nav a").click();
      await findHere(page, say).click();
      await shown(jobRow(page, titleOf(language, 5)), { timeout: STEP_MS });
      await ended(way);
      assert.equal(await rows(page), 5);
      // They go to another page while the AI reads the first part.
      await page.goto("applycalm://app/index.html#find/new");
      await lists("way=load");
      await findHere(page, say).click();
      await shown(button(page, say("findJobs.look.stop")), { timeout: STEP_MS });
      await opens(page, say, forms.pageUrl("employer").replace("127.0.0.1", SITE));
      await shown(main(page).getByText(say("findJobs.state.awayTitle"), EXACT), {
        timeout: STEP_MS,
      });
      writeFileSync(end, "");
      await stops(way, "away", 3);
      // The browser shows another page, so the one button leads back to the list, and then reads it.
      const notice = inNotice(way, "away");
      const open = main(page).getByRole("button", { name: say("findJobs.look.page"), ...EXACT });
      assert.equal(await open.count(), 1);
      await notice.getByRole("button").click();
      await shown(notice.getByRole("button", { name: say("findJobs.here.press") }), {
        timeout: STEP_MS,
      });
      assert.equal(await open.count(), 0);
      await picture("back");
      await page.goto("applycalm://app/index.html#find/new");
      await lists("way=load&gate=2");
      await findHere(page, say).click();
      await stops(way, "signIn", 3);
      await setPageSize(page, { width: 900, height: 760 });
      await picture("narrow");
    });
  });

void test("the X of the list's tab ends the reading, and the list opens again", LIMIT, async () => {
  const end = cue("closed");
  const turns = [
    partTurn("en", { from: 1, to: 3 }),
    partTurn("en", { from: 4, to: 6 }, end),
    judged("en", { from: 1, to: 6 }),
  ];
  await inApp("closed", { language: "en", turns }, async (way) => {
    const { app, page, say } = way;
    await reads(way, "way=load&each=3&total=30");
    await turnsBegun(way, 2);
    await goesOn(way, "readingMore", "3");
    const strip = page.getByRole("list", { name: say("browser.tabs") });
    await strip.getByRole("button", { name: say("browser.closeTab") }).click();
    const notice = inNotice(way, "away");
    await shown(notice, { timeout: STEP_MS });
    await shown(strip.getByText(say("browser.newTab"), EXACT));
    writeFileSync(end, "");
    await stops(way, "away", 6);
    await notice.getByRole("button").click();
    await shown(notice.getByRole("button", { name: say("findJobs.here.press") }), {
      timeout: STEP_MS,
    });
    assert.equal(await rowsOnPage(app), 3);
  });
});

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a next page that shows no job is not the list's end`,
    LIMIT,
    async () => {
      const first = { from: 1, to: 3 };
      const turns = [partTurn(language, first), judged(language, first)];
      await inApp(`empty-${language}`, { language, turns }, async (way) => {
        await reads(way, `way=next&each=3&total=6&empty=2&lang=${language}`);
        await stops(way, "empty", 3);
        assert.equal(await main(way.page).getByText(way.say("findJobs.look.listEnds")).count(), 0);
      });
    },
  );

/** Presses Find jobs here for the page in an application's own tab, and says yes to its site. */
async function readsFromApplication({ page, say }: Way, address: string): Promise<void> {
  await opens(page, say, address);
  await until("the list in the application's tab", () => tabsAt(page, address) === 1 || undefined);
  const press = page.locator("[data-part=find-here]:not(:disabled)");
  await shown(press, { state: "attached", timeout: STEP_MS });
  await page.getByRole("combobox", { name: say("browser.more"), ...EXACT }).click();
  await page.getByRole("option", { name: say("findJobs.here.press"), ...EXACT }).click();
  const yes = listCard(page).getByRole("button", { name: say("findJobs.site.yes") });
  await shown(yes, { timeout: STEP_MS });
  await yes.click();
}

for (const hops of ["", "&hops=1"])
  void test(
    `a list in an application's tab is read on${hops && ", though it opens in two steps"}`,
    LIMIT,
    async () => {
      const form = forms.pageUrl("greenhouse");
      const turns = [
        applicationTurn(form, { title: "Map Editor", company: "Kestrel Maps" }),
        partTurn("en", { from: 1, to: 3, wishes: WISHED }),
        partTurn("en", { from: 4, to: 5, link: 1, wishes: WISHED }),
        judged("en", { from: 1, to: 5 }),
      ];
      await inApp(`application${hops && "-hops"}`, { language: "en", turns }, async (way) => {
        const { page, say } = way;
        await newWorkspace(page);
        await send(page, say, forms.pageUrl("employer"));
        await siteCard(page, say, form);
        await readsFromApplication(way, `${LIST}?way=next&each=3&total=5${hops}`);
        await shown(jobRow(page, titleOf("en", 5)), { timeout: STEP_MS });
        await ended(way);
        assert.equal(await rows(page), 5);
        await shown(main(page).getByText(say("findJobs.look.listEnds"), EXACT));
        await way.picture("end");
      });
    },
  );

void test("the app never came to the front while the tests ran", () => {
  for (const check of neverInFront) check();
});
