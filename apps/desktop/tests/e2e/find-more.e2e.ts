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
import { tabPage } from "./fill-steps.ts";
import {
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
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const EXACT = { exact: true } as const;
const neverInFront = watchFront();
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

interface Part {
  readonly from: number;
  readonly to: number;
  /** The number of its first link. A page that grows keeps counting, and a new page starts at 1. */
  readonly link?: number;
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
  const { calls } = listedTurn(jobsOf(language, part), ["yes", "unknown", "unknown"]);
  const from = (part.link ?? part.from) - 1;
  const linked = calls.map(({ name, arguments: given }) => {
    const jobs = given.jobs.map((job) => ({ ...job, link: job.link + from }));
    return { name, arguments: { ...given, jobs } };
  });
  return { calls: linked, ...(endsWhen === undefined ? {} : { endsWhen }) };
}
const judged = (language: Language, part: Part) => judgedTurn(jobsOf(language, part));

interface Way {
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

const rowsOnPage = (app: RunningApp): Promise<number> =>
  tabPage(app, LIST).locator("main li").count();
const rows = (page: Page): Promise<number> => main(page).locator("[data-part=found-job]").count();

const ended = ({ page, say }: Way) =>
  shown(button(page, say("findJobs.look.stop")), { state: "detached", timeout: STEP_MS });

/** What a person sees while a later part of the list is read: what it does, how far it is, and Stop. */
async function goesOn({ page, say }: Way, does: "readingMore" | "readingNext", soFar: string) {
  const says = say(`findJobs.look.${does}`, { site: `\u2068${SITE}\u2069` });
  const status = main(page).getByRole("status").filter({ hasText: says });
  await shown(status, { timeout: STEP_MS });
  await shown(main(page).getByText(soFar, EXACT));
  await shown(button(page, say("findJobs.look.stop")));
}

/** Runs `steps` in an app whose AI gives `turns`, with a saved person and an open window. */
async function inApp(
  name: string,
  { language, turns }: { language: Language; turns: readonly object[] },
  steps: (way: Way) => Promise<void>,
): Promise<void> {
  const userData = freshFolder(`find-more-${name}`);
  scriptTurns(userData, turns);
  const appearance = language === "en" ? "light" : "dark";
  const app = await startApp(userData, { language, appearance }, { siteHere: SITE });
  const { page } = app;
  const picture = (shot: string) => attachmentShot(page, join(shots, `${name}-${shot}.png`));
  try {
    await setPageSize(page, { width: 1280, height: 760 });
    await savePerson(page, language);
    await page.goto("applycalm://app/index.html#find");
    await steps({ app, page, say: messagesOf(language), picture });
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
  await inApp("load-en", { language: "en", turns }, async (way) => {
    const { app, page, say, picture } = way;
    await reads(way, "way=load&each=3&total=7");
    await goesOn(way, "readingMore", say("findJobs.look.soFar_other", { n: "3" }));
    // One press at a time: the next waits until this part is read.
    assert.equal(await rowsOnPage(app), 6);
    await picture("reading");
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
    await goesOn(way, "readingNext", say("findJobs.look.soFar_few", { n: "3" }));
    assert.equal(new URL(tabPage(app, LIST).url()).searchParams.get("page"), "2");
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
      await until("second part of the list", async () =>
        (await rowsOnPage(app)) === 6 ? true : undefined,
      );
      const soFar = language === "en" ? "findJobs.look.soFar_other" : "findJobs.look.soFar_few";
      await goesOn(way, "readingMore", say(soFar, { n: "3" }));
      await tabPage(app, LIST).locator("h1").click();
      // It says so at once, though the AI still sorts what was read before.
      const notice = main(page).getByText(say("findJobs.state.takenTitle"), EXACT);
      await shown(notice, { timeout: STEP_MS });
      await picture("at-once");
      writeFileSync(end, "");
      await shown(jobRow(page, titleOf(language, 6)), { timeout: STEP_MS });
      await ended(way);
      await shown(notice);
      assert.deepEqual([await rows(page), await rowsOnPage(app)], [6, 6]);
      await picture("kept");
    });
  });

void test("a way on that only the person may press is left to them", LIMIT, async () => {
  const turns = [
    partTurn("en", { from: 1, to: 3 }),
    judged("en", { from: 1, to: 3 }),
    partTurn("en", { from: 4, to: 5, link: 1 }),
    judged("en", { from: 4, to: 5 }),
  ];
  await inApp("by-hand-en", { language: "en", turns }, async (way) => {
    const { app, page, say, picture } = way;
    await reads(way, "way=script&each=3&total=5");
    await shown(main(page).getByText(say("findJobs.state.byHandTitle"), EXACT), {
      timeout: STEP_MS,
    });
    await ended(way);
    assert.equal(await rows(page), 3);
    await picture("asks");
    await tabPage(app, LIST).getByRole("link", { name: "Next page" }).click();
    await findHere(page, say).click();
    await shown(jobRow(page, titleOf("en", 5)), { timeout: STEP_MS });
    await ended(way);
    assert.equal(await rows(page), 5);
    await shown(main(page).getByText(say("findJobs.look.listEnds"), EXACT));
  });
});

after(() => {
  neverInFront();
});
