// Find jobs from the person's words alone, in the real app (ARCHITECTURE §6.6): the web search
// gives a list of pages, and Read its jobs opens one and reads its jobs. The AI
// and its search are a scripted stand-in, and every site is a made-up page of this computer
// (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-pages
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import {
  jobRow,
  jobsOf,
  judgedTurn,
  type Language,
  listCard,
  listedTurn,
  personOf,
  savePerson,
  scriptTurns,
  SITE,
} from "./find-jobs-steps.ts";
import {
  button,
  forms,
  main,
  MORE,
  moreTurn,
  OPENINGS,
  pageRow,
  searchTurn,
  SIGN_IN,
  WORDS,
} from "./find-pages-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const EXACT = { exact: true } as const;
const neverInFront = watchFront();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/find-pages");
mkdirSync(shots, { recursive: true });

const drawn = [
  ["Frontend Engineer, Maps", "Berlin", "React and TypeScript, 5 years."],
  ["Map Tiles Engineer", "Remote", "Rust, and map tiles."],
  ["Office Manager", "Vienna", "You run our office in Vienna."],
].map(([title = "", place = "", quote = ""]) => ({
  title,
  place,
  company: "Kestrel Maps",
  verdict: "look" as const,
  fits: { text: quote, quote },
  gap: null,
}));

/** A posting that shows its pay says something of the wish for one. The Arabic ones name no period. */
const answered = (language: Language) =>
  jobsOf(language).map((job) =>
    language === "ar" || job.pay === undefined
      ? job
      : { ...job, holds: ["yes", "yes", "yes"] as const },
  );

interface Way {
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly picture: (name: string) => Promise<unknown>;
}

/** What the sign says of three pages. */
const pagesFound = (say: Say, language: Language) =>
  language === "en"
    ? say("notice.look.pages_other", { n: "3" })
    : say("notice.look.pages_few", { n: "3" });

/** The words and one press give the pages, with a sign of the work and Stop meanwhile. */
async function searches({ page, say, language, picture }: Way, userData: string, end: string) {
  await page.goto("applycalm://app/index.html#find");
  const { typed, board } = WORDS[language];
  await shown(main(page).getByText(personOf(language).roles[0] ?? "", { exact: true }));
  await main(page)
    .getByRole("textbox", { name: say("findJobs.ask") })
    .fill(typed.join(language === "en" ? ", " : "، "));
  await picture("start");
  await button(page, say("findJobs.next")).click();
  await shown(main(page).getByText(say("findPages.searching")), { timeout: STEP_MS });
  await shown(button(page, say("findJobs.look.stop")));
  await picture("searching");
  // Elsewhere the sidebar says that it goes on, and then how many pages it found.
  await page.goto("applycalm://app/index.html#applications");
  const sign = page.locator("[data-part=folder-look]");
  await shown(sign.getByText(say("findJobs.atWork")), { timeout: STEP_MS });
  await picture("elsewhere");
  writeFileSync(end, "");
  await shown(sign.getByText(pagesFound(say, language)), { timeout: STEP_MS });
  await picture("found-elsewhere");
  await page.goBack();
  await shown(pageRow(page, board), { timeout: STEP_MS });
  assert.equal(await main(page).locator("[data-part=found-page]").count(), 3);
  assert.equal(await main(page).getByText("Made up").count(), 0);
  await picture("pages");
  const [told = ""] = toldTasks(userData);
  for (const words of typed) assert.ok(told.includes(words));
  const { did, name, company } = personOf(language);
  for (const kept of [did, name, company, "rana@example.com"]) assert.ok(!told.includes(kept));
}

const lookAt = (page: Page, say: Say, title: string) =>
  pageRow(page, title).getByRole("button", { name: new RegExp(`^${say("findPages.look")}`, "u") });

/** Read its jobs opens the page, asks for its site once, and its jobs come into the list. */
async function looks({ page, say, language, picture }: Way) {
  const { board } = WORDS[language];
  await lookAt(page, say, board).click();
  const card = listCard(page);
  await shown(card.getByRole("heading", { name: new RegExp(SITE, "u") }), { timeout: STEP_MS });
  await picture("site");
  await card.getByRole("button", { name: say("findJobs.site.yes") }).click();
  await shown(jobRow(page, jobsOf(language)[0]?.title ?? ""), { timeout: STEP_MS });
  const pages = main(page).getByRole("button", {
    name: new RegExp(`^${say("findPages.folded")}`, "u"),
  });
  // Two pages are left to read, so they stay in view, and one press leads past them to the jobs.
  await shown(pages, { timeout: STEP_MS });
  await shown(button(page, say("findJobs.look.stop")), { state: "detached", timeout: STEP_MS });
  assert.equal(await pages.getAttribute("aria-expanded"), "true");
  assert.equal(await main(page).locator("[data-part=found-job] .text-link").count(), 0);
  await picture("jobs");
  await button(page, say("findPages.seeJobs")).click();
  await picture("jobs-seen");
  await lookAt(page, say, OPENINGS).click();
  // The second page's jobs join those of the first, with no card for the same site.
  await shown(jobRow(page, "Office Manager"), { timeout: STEP_MS });
  await shown(jobRow(page, jobsOf(language)[1]?.title ?? ""));
  await shown(button(page, say("findJobs.look.stop")), { state: "detached", timeout: STEP_MS });
  const gave = main(page).locator("[data-part=new-jobs]");
  await shown(gave.filter({ hasText: OPENINGS }));
  // The jobs of the first page have no mark, and those of this one do.
  const marked = jobRow(page, "").filter({ has: page.getByText(say("findPages.isNew"), EXACT) });
  assert.equal(await marked.count(), drawn.length);
  await picture("both");
}

/** A page with a sign-in says so with its next step, and stays not read. */
async function needsSignIn({ page, say, picture }: Way) {
  await lookAt(page, say, SIGN_IN).click();
  await shown(page.getByRole("alert").filter({ hasText: say("findJobs.here.signIn") }), {
    timeout: STEP_MS,
  });
  await shown(pageRow(page, SIGN_IN).getByText(say("findPages.signIn")));
  // It asks before the site's card, so no yes was asked for a page that can't be read.
  assert.equal(await listCard(page).count(), 0);
  await picture("sign-in");
}

/** Whether the person sees it, with nothing over it and not scrolled away. */
const inView = (found: Locator): Promise<boolean> =>
  found.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const top = document.elementFromPoint(x + width / 2, y + height / 2);
    return top !== null && (element === top || element.contains(top));
  });

/** The same search once more says how many pages are new, and then that none is. */
async function searchesAgain({ page, say, picture }: Way) {
  await button(page, say("findPages.again")).click();
  const one = say("findPages.new_one", { n: "1" });
  const news = main(page).getByText(one, EXACT);
  await shown(news, { timeout: STEP_MS });
  // Search again stands under the pages, and what came of it over them.
  assert.ok(await inView(news));
  assert.equal(
    await main(page).locator("[data-part=found-page]").first().getByText(MORE).count(),
    1,
  );
  await picture("new-pages");
  await button(page, say("findPages.again")).click();
  const none = main(page).getByText(say("findPages.end.noNewTitle"), EXACT);
  await shown(none, { timeout: STEP_MS });
  assert.ok(await inView(none));
  // The page that waits has the one main button.
  assert.equal(await main(page).locator("button.bg-action:enabled").count(), 1);
  assert.equal(await button(page, say("findPages.again")).count(), 1);
  await picture("no-new-pages");
}

for (const { language, appearance } of [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
] as const) {
  void test(
    `in ${language}, the person's words find pages, and two of them give one list`,
    LIMIT,
    async () => {
      const userData = freshFolder(`find-pages-${language}`);
      const end = join(freshFolder(`find-pages-end-${language}`), "end");
      const jobs = jobsOf(language);
      scriptTurns(userData, [
        searchTurn(language, { endsWhen: end }),
        listedTurn(answered(language), ["yes", "yes", "unknown"]),
        judgedTurn(jobs),
        listedTurn(drawn, ["yes", "unknown", "unknown"]),
        judgedTurn(drawn),
        moreTurn(language),
        moreTurn(language),
      ]);
      const app = await startApp(userData, { language, appearance }, { siteHere: SITE });
      const { page } = app;
      const picture = (name: string) =>
        attachmentShot(page, join(shots, `${language}-${appearance}-${name}.png`));
      const way: Way = { page, say: messagesOf(language), language, picture };
      try {
        await setPageSize(page, { width: 1280, height: 760 });
        await savePerson(page, language);
        await searches(way, userData, end);
        await looks(way);
        await needsSignIn(way);
        await searchesAgain(way);
        await setPageSize(page, { width: 900, height: 760 });
        await picture("narrow");
      } finally {
        await app.close();
      }
    },
  );
}

after(() => {
  neverInFront();
});
