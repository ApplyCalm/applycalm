// A look again that does not come to its end, in the real app (ARCHITECTURE §6.6): the person stops it
// on the second of four pages, the app closes, and the next day's look goes on where it stopped. One
// page is gone by then, and one job has an application. The AI is a scripted stand-in, and every page
// is a made-up one of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-again-cut
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import {
  BOARD,
  button,
  CAREERS,
  ended,
  EXACT,
  forms,
  judges,
  main,
  numbered,
  onBoard,
  reads,
  titleOf,
  tomorrow,
  turnsBegun,
  type Way,
} from "./find-again-steps.ts";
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
import { send, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { goTo } from "./sign-steps.ts";

const neverInFront = watchFront();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/find-again");
mkdirSync(shots, { recursive: true });

const LONG = {
  en: ["Map Editor 1", "Kestrel Maps", "Vienna"],
  ar: ["محرّر خرائط 1", "خرائط العاصفة", "القاهرة"],
} as const;
const longJobs = (language: Language) => {
  const [title, company, place] = LONG[language];
  return [{ title, company, place, verdict: "good" as const, fits: null, gap: null }];
};
const CLOSED = [
  {
    title: "Frontend Engineer, Maps",
    company: "Kestrel Maps",
    place: "Berlin",
    verdict: "out" as const,
    fits: null,
    gap: null,
  },
];
/** The four lists, each on a page of its own. */
const pagesOf = (language: Language) => [
  `${BOARD}?board-${language}`,
  `${onBoard("jobs-more")}?way=load&each=1&total=1&lang=${language}`,
  `${onBoard("jobs-en")}?day=${language}`,
  `${CAREERS}?careers-${language}`,
];

/** The first day: four lists are read into one search. */
async function readsFour(way: Way): Promise<void> {
  const { page, say, language } = way;
  for (const [at, address] of pagesOf(language).entries()) {
    await openList(page, say, address);
    await findHere(page, say).click();
    // Each site asks once.
    if (address === pagesOf(language)[0] || address.startsWith(CAREERS)) {
      const yes = listCard(page).getByRole("button", { name: say("findJobs.site.yes") });
      await shown(yes, { timeout: STEP_MS });
      await yes.click();
    }
    // One turn reads it and one compares its jobs.
    await turnsBegun(way, 2 * at + 2);
    await ended(way);
    if (address.includes("jobs-daily")) await tomorrow(way);
  }
}

/** Stop on the second page keeps what the first one gave, and says how many are left. */
async function stops(way: Way, held: string): Promise<void> {
  const { page, say, picture } = way;
  await button(page, say("findAgain.press")).click();
  await turnsBegun(way, 10);
  const at = say("findAgain.lookingPage", { at: "2", of: "4" });
  await shown(main(page).getByRole("status").filter({ hasText: at }), { timeout: STEP_MS });
  await picture("page-2-of-4");
  await button(page, say("findJobs.look.stop")).click();
  await shown(main(page).getByText(say("findJobs.state.stoppedTitle"), EXACT), {
    timeout: STEP_MS,
  });
  await shown(main(page).getByText(numbered(way, "findAgain.remaining", 3), EXACT));
  await shown(button(page, say("findJobs.state.compare")));
  await shown(jobRow(page, titleOf(way, "ui")));
  await picture("stopped");
  writeFileSync(held, "");
}

/** After a restart the start page says where it stopped, and one press goes on to the end. */
async function goesOn(way: Way): Promise<void> {
  const { page, say, picture } = way;
  await page.goto("applycalm://app/index.html#find");
  const search = main(page).getByRole("region", { name: say("findJobs.searches") });
  await shown(search.getByText(new RegExp(say("findJobs.cutShort"), "u")));
  await picture("start-after-restart");
  await search.getByRole("button", { name: new RegExp(`^${say("findAgain.press")}`, "u") }).click();
  const missed = main(page).locator("[data-part=missed-pages]");
  await shown(missed.getByText(numbered(way, "findAgain.unread", 1), EXACT), { timeout: STEP_MS });
  await ended(way);
  assert.equal(await missed.locator("[data-part=found-page]").count(), 1);
  await shown(jobRow(page, titleOf(way, "data")));
  await picture("page-gone");
}

/** A job that has an application says what became of it, leads there and takes no tick. */
async function applies(way: Way): Promise<void> {
  const { page, say, picture } = way;
  const list = new URL(page.url()).hash;
  await goTo(page, "#workspace/new");
  await send(page, say, forms.pageUrl("employer").replace("127.0.0.1", SITE) + "?job=board-2");
  await siteCard(page, say, forms.pageUrl("greenhouse"));
  await goTo(page, list);
  const title = page.getByText(titleOf(way, "editor"), EXACT);
  const row = main(page).locator("[data-part=found-job]").filter({ has: title });
  await shown(row.getByText(say("findJobs.look.started"), EXACT), { timeout: STEP_MS });
  assert.equal(await row.getByRole("checkbox").count(), 0);
  await row.scrollIntoViewIfNeeded();
  await picture("application-waits");
  await page.evaluate(() => window.applycalm.stopJob("1"));
  for (const status of ["applied", "interview", "archived"] as const) {
    await page.evaluate(
      (to) => window.applycalm.moveApplication({ application: "1", status: to }),
      status,
    );
    await shown(row.getByText(say(`status.${status}`), EXACT), { timeout: STEP_MS });
    assert.equal(await row.getByRole("checkbox").count(), 0);
    await picture(`application-${status}`);
  }
}

for (const { language, appearance } of [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
] as const)
  void test(
    `in ${language}, a look again that was stopped goes on after a restart`,
    LIMIT,
    async () => {
      const userData = freshFolder(`find-again-cut-${language}`);
      const held = join(freshFolder(`find-again-cut-${language}-cues`), "held");
      const none = () => reads(language, []);
      const settings = { language, appearance };
      scriptTurns(userData, [
        reads(language, ["editor", "office"]),
        judges(language, ["editor", "office"]),
        listedTurn(longJobs(language), []),
        judgedTurn(longJobs(language)),
        listedTurn(CLOSED, []),
        judgedTurn(CLOSED),
        reads(language, ["tiles"]),
        judges(language, ["tiles"]),
        // The next day: new jobs on the first page, and a Stop on the second.
        reads(language, ["ui"]),
        reads(language, [], { endsWhen: held }),
      ]);
      const picture = (shot: Parameters<typeof attachmentShot>[0]) => (name: string) =>
        attachmentShot(shot, join(shots, `${language}-${appearance}-${name}.png`));
      const opens = async () => {
        const app = await startApp(userData, settings, { siteHere: SITE });
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 760 });
        return { userData, app, page, say: messagesOf(language), language, picture: picture(page) };
      };
      const first = await opens();
      try {
        await savePerson(first.page, language);
        await first.page.goto("applycalm://app/index.html#find/new");
        await readsFour(first);
        await stops(first, held);
      } finally {
        writeFileSync(held, "");
        await first.app.close();
      }
      const [, , closed = ""] = pagesOf(language);
      forms.closePosting(closed);
      scriptTurns(userData, [
        // What the stopped look had is passed, and the lists after it are read. One is empty by now.
        none(),
        none(),
        none(),
        reads(language, ["again", "data"]),
        judges(language, ["ui", "data"]),
        applicationTurn(forms.pageUrl("greenhouse"), {
          title: titleOf(first, "editor"),
          company: "Kestrel Maps",
        }),
      ]);
      const second = await opens();
      try {
        await goesOn(second);
        await applies(second);
      } finally {
        await second.app.close();
      }
    },
  );

after(() => {
  neverInFront();
});
