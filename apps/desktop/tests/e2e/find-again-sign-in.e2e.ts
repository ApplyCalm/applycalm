// A look again at lists whose sign-in ran out, in the real app (ARCHITECTURE §6.6): each sends itself
// to its site's sign-in once it has loaded, the first one on show and the last one in a tab of its
// own. The list between them is read all the same. The AI is a scripted stand-in, and every page is a
// made-up one of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-again-sign-in
import assert from "node:assert/strict";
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
  listTabs,
  main,
  numbered,
  onBoard,
  reads,
  turnsBegun,
  type Way,
} from "./find-again-steps.ts";
import {
  findHere,
  judgedTurn,
  listCard,
  listedTurn,
  openList,
  savePerson,
  scriptTurns,
  SITE,
} from "./find-jobs-steps.ts";
import { toldTasks } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
after(() => forms.close());

const LISTS = [`${BOARD}?board-en`, `${onBoard("jobs-en")}?day=en`, `${CAREERS}?careers-en`];

const FRONTEND = [
  {
    title: "Frontend Engineer, Maps",
    company: "Kestrel Maps",
    place: "Berlin",
    verdict: "good" as const,
    fits: null,
    gap: null,
  },
];
const picture = () => Promise.resolve();

/** Reads the three lists into one search. The first and the last then sign the person out. */
async function readsThree(way: Way): Promise<void> {
  const { page, say, app } = way;
  for (const [at, address] of LISTS.entries()) {
    await openList(page, say, address);
    await findHere(page, say).click();
    if (at !== 1) {
      const yes = listCard(page).getByRole("button", { name: say("findJobs.site.yes") });
      await shown(yes, { timeout: STEP_MS });
      await yes.click();
    }
    // One turn reads it and one compares its jobs.
    await turnsBegun(way, 2 * at + 2);
    await ended(way);
    for (const tab of listTabs(app))
      await tab.evaluate(() => localStorage.setItem("signed out", "yes"));
  }
}

void test("lists that send themselves to a sign-in are passed, and say so", LIMIT, async () => {
  const userData = freshFolder("find-again-sign-in");
  scriptTurns(userData, [
    reads("en", ["editor", "office"]),
    judges("en", ["editor", "office"]),
    listedTurn(FRONTEND, []),
    judgedTurn(FRONTEND),
    reads("en", ["tiles"]),
    judges("en", ["tiles"]),
    reads("en", []),
  ]);
  const app = await startApp(userData, { language: "en", appearance: "light" }, { siteHere: SITE });
  const { page } = app;
  const say = messagesOf("en");
  const way: Way = { userData, app, page, say, language: "en", picture };
  try {
    await setPageSize(page, { width: 1280, height: 760 });
    await savePerson(page, "en");
    await page.goto("applycalm://app/index.html#find/new");
    await readsThree(way);
    await button(page, say("findAgain.press")).click();
    const missed = main(page).locator("[data-part=missed-pages]");
    await shown(missed.getByText(numbered(way, "findAgain.unread", 2), EXACT), {
      timeout: STEP_MS,
    });
    assert.equal(await missed.getByText(say("findPages.signIn"), EXACT).count(), 2);
    // The one list that could be read took the one turn.
    assert.equal(toldTasks(userData).length, 7);
  } finally {
    await app.close();
  }
});

after(() => {
  neverInFront();
});
