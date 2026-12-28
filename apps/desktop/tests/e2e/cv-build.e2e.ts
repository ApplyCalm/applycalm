// Building a CV with the agent, the whole way in the real app (ARCHITECTURE §7, step 1): from the
// person's own page, with the card before it is read and the rest of it behind a button they press
// themselves, through the import's review, a closed app, the agent's questions and the finished CV.
// Then from nothing, out of an application that waits for a CV, with a run that failed on the way.
// The AI is a scripted stand-in, and the page is a made-up one of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts cv-build
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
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
  answersTurnOf,
  askTurnOf,
  openingTurnOf,
  pageTurnOf,
  personOf,
  SITE,
} from "./cv-build-steps.ts";
import { type Language, scriptTurns } from "./find-jobs-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, siteCard, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { opens, siteTab } from "./profile-steps.ts";
import { goTo } from "./sign-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/cv-build");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const pageAt = (language: Language) =>
  forms.pageUrl(`person-${language}`).replace("127.0.0.1", SITE);
startedSites.push(new URL(pageAt("en")).origin);
const WINDOW = { width: 1280, height: 760 };
const SORTED = "sorted";

const main = (page: Page) => page.locator("main");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole("link", { name, exact: true });
const words = (page: Page, text: string) => main(page).getByText(text, { exact: true });
const readPress = (page: Page) => page.locator("[data-part=read-page]:not(:disabled)");

interface Way {
  readonly app: RunningApp;
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly picture: (name: string) => Promise<unknown>;
}

/** The CVs page of a person with none offers it, and the first choice opens the browser. */
async function begins({ page, say, picture }: Way) {
  await goTo(page, "#cv");
  await shown(link(page, say("cvBuild.build")), { timeout: STEP_MS });
  await picture("no-cv");
  await link(page, say("cvBuild.build")).click();
  await shown(words(page, say("cvBuild.start.question")), { timeout: STEP_MS });
  await picture("start");
  await button(page, say("cvBuild.start.pageGo")).click();
  await shown(words(page, say("cvBuild.page.title")), { timeout: STEP_MS });
  assert.equal(await readPress(page).count(), 0, "no page is open yet");
  await picture("open-page");
}

/** Nothing is read before the card's yes, and the rest of the page after the person's own press. */
async function readsPage({ app, page, say, language, picture }: Way) {
  const address = pageAt(language);
  await opens(page, say, address);
  await shown(readPress(page), { timeout: STEP_MS });
  await readPress(page).click();
  const card = page.locator("[data-part=own-page-card]");
  await shown(card.getByRole("heading", { name: new RegExp(SITE, "u") }), { timeout: STEP_MS });
  await shown(card.getByText(address, { exact: true }));
  await picture("card");
  await card.getByRole("button", { name: say("cvBuild.card.no") }).click();
  await shown(words(page, say("cvBuild.page.title")));
  assert.equal(await words(page, say("cvBuild.page.parts")).count(), 0, "a no keeps nothing");
  await readPress(page).click();
  await card.getByRole("button", { name: say("cvBuild.card.yes") }).click();
  await shown(words(page, say("cvBuild.page.parts")), { timeout: STEP_MS });
  const tab = await siteTab(app, address);
  // The app pressed nothing in the page, so its button is still there for the person.
  await tab.getByRole("button", { name: personOf(language).all }).click();
  await shown(readPress(page), { timeout: STEP_MS });
  await readPress(page).click();
  await shown(readPress(page), { timeout: STEP_MS });
  // The same page took its own place, and the site's card does not come twice.
  await shown(words(page, say("cvBuild.page.again")), { timeout: STEP_MS });
  assert.equal(await main(page).getByRole("listitem").filter({ hasText: SITE }).count(), 1);
  await picture("parts");
}

/** The review shows what the page says and names what it doesn't. */
async function reviews({ page, say, language, picture }: Way, userData: string) {
  const person = personOf(language);
  assert.ok(!existsSync(fakeTasksFile(userData)), "nothing has gone to the agent");
  await button(page, say("cvBuild.page.continue")).click();
  await shown(button(page, say("import.stop")), { timeout: STEP_MS });
  await picture("sorting");
  writeFileSync(join(userData, SORTED), "");
  await shown(button(page, say("import.given.save")), { timeout: STEP_MS });
  await shown(page.locator("[data-part=unsaid]").getByText(person.madeUp.replace(".", "")));
  await shown(main(page).getByText(person.did2, { exact: true }));
  assert.equal(await main(page).getByText(person.madeUp, { exact: true }).count(), 0);
  await shown(words(page, "rana@example.com"));
  await picture("review");
  const [task = ""] = toldTasks(userData);
  assert.ok(task.includes(person.did) && task.includes(person.did2));
  for (const around of [person.messages, person.other, "http://", "/messaging"])
    assert.ok(!task.includes(around), `the agent was told ${around}`);
}

/** A closed app has the review with its change again, and says so on the CVs page. */
async function comesBack(way: Way, userData: string): Promise<Way> {
  const { page, say, language } = way;
  await page.getByLabel(say("import.cvName")).first().fill("Help desk");
  await until("the changed name in the workspace", async () => {
    const { phase } = await page.evaluate(() => window.applycalm.openCvImport(null));
    return phase.kind === "review" && phase.values["cv-0-name"] === "Help desk" ? true : undefined;
  });
  await way.app.close();
  scriptTurns(userData, [askTurnOf(language), answersTurnOf(language, say("cvBuild.yourAnswers"))]);
  const app = await startApp(userData, undefined, { siteHere: SITE });
  const next = { ...way, app, page: app.page, picture: pictures(app.page, language) };
  await setPageSize(app.page, WINDOW);
  await goTo(app.page, "#cv");
  await shown(link(app.page, say("cvBuild.elsewhereOpen")).first(), { timeout: STEP_MS });
  await next.picture("coming-back");
  await link(app.page, say("cvBuild.elsewhereOpen")).first().click();
  await shown(button(app.page, say("import.given.save")), { timeout: STEP_MS });
  assert.equal(await app.page.getByLabel(say("import.cvName")).first().inputValue(), "Help desk");
  return next;
}

/** The saved CV, the agent's one question beside ApplyCalm's own, and the answers in a list. */
async function answers({ page, say, language, picture }: Way) {
  const person = personOf(language);
  await button(page, say("import.given.save")).click();
  await shown(words(page, say("cvBuild.offer.title")), { timeout: STEP_MS });
  await picture("offer");
  await button(page, say("cvBuild.offer.ask")).click();
  await shown(words(page, say("cvBuild.asks.contactMore")), { timeout: STEP_MS });
  const box = page.getByLabel(say("cvBuild.asks.answer"));
  await box.fill(person.reach);
  await button(page, say("cvBuild.asks.next")).click();
  await shown(words(page, person.question), { timeout: STEP_MS });
  await picture("question");
  await box.fill(person.answer);
  await button(page, say("cvBuild.asks.last")).click();
  await shown(words(page, person.answer), { timeout: STEP_MS });
  await picture("answers");
}

/** The answers go through the same review into the same CV, and the end leads on. */
async function finishes({ page, say, language, picture }: Way) {
  const [first = ""] = personOf(language).lines;
  await button(page, say("cvBuild.answers.send")).click();
  await shown(button(page, say("import.given.save")), { timeout: STEP_MS });
  await shown(main(page).getByText(first).first());
  await picture("added");
  await button(page, say("import.given.save")).click();
  await shown(words(page, say("cvBuild.done.title")), { timeout: STEP_MS });
  await picture("done");
  const cvs = await page.evaluate(() => window.applycalm.listCvs());
  assert.equal(cvs.length, 1, "the answers made no second CV");
  assert.ok(cvs[0]?.entries.some(({ name }) => name === first));
  await link(page, say("cvBuild.done.open")).click();
  await shown(
    main(page)
      .getByRole("heading", { name: cvs[0]?.name ?? "" })
      .first(),
    {
      timeout: STEP_MS,
    },
  );
  await until("the end of the build", async () =>
    (await page.evaluate(() => window.applycalm.getCvImportStatus())) === null ? true : undefined,
  );
}

const LOOK = { en: "light", ar: "dark" } as const;
const pictures = (page: Page, language: Language) => (name: string) =>
  attachmentShot(page, join(shots, `${language}-${LOOK[language]}-${name}.png`));

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the agent builds a CV from the person's page and asks what is missing`,
    LIMIT,
    async () => {
      const userData = freshFolder(`cv-build-${language}`);
      const say = messagesOf(language);
      const { host } = new URL(pageAt(language));
      const sorts = pageTurnOf(language, host);
      scriptTurns(userData, [{ ...sorts, endsWhen: join(userData, SORTED) }]);
      const appearance = LOOK[language];
      const app = await startApp(userData, { language, appearance }, { siteHere: SITE });
      let way: Way = { app, page: app.page, say, language, picture: pictures(app.page, language) };
      try {
        await setPageSize(app.page, WINDOW);
        await begins(way);
        await readsPage(way);
        await reviews(way, userData);
        way = await comesBack(way, userData);
        await answers(way);
        await finishes(way);
      } finally {
        await way.app.close();
      }
    },
  );

const readsNow = async ({ page, say }: Way, path: string) => {
  const { href } = new URL(path, forms.pageUrl("employer"));
  await opens(page, say, href);
  // The press works while a page loads, so the one before could be read.
  await until(`${href} on show`, async () => {
    const state = await page.evaluate(() => window.applycalm.getTabState());
    return state?.address === href && !state.loading ? true : undefined;
  });
  await shown(readPress(page), { timeout: STEP_MS });
  await readPress(page).click();
};

/** Each page that can't be read says why, and what to do next. No address of a real site opens. */
async function refuses(way: Way) {
  const { page, say, picture } = way;
  // The name of the site leads to this computer, where nothing answers it.
  await button(page, say("cvBuild.page.linkedIn")).click();
  await shown(words(page, say("cvBuild.page.notOpened")), { timeout: STEP_MS });
  const state = await page.evaluate(() => window.applycalm.getTabState());
  assert.equal(state?.address, "https://www.linkedin.com/in/me/");
  await picture("not-opened");
  await readsNow(way, "/messaging/");
  await shown(words(page, say("cvBuild.page.refused.private")), { timeout: STEP_MS });
  await picture("refused-private");
  await readsNow(way, "/person-sends#sign-in");
  await shown(words(page, say("cvBuild.page.refused.signIn")), { timeout: STEP_MS });
  await picture("refused-sign-in");
  await opens(page, say, forms.pageUrl("slow"));
  await shown(words(page, say("cvBuild.page.loading")), { timeout: STEP_MS });
  assert.equal(await readPress(page).count(), 1, "what is on show can be read all the same");
  await picture("loading");
}

/** A stopped run and one that found nothing keep the page, each with one way on. */
async function triesAgain(way: Way) {
  const { page, say, language, picture } = way;
  await readsNow(way, `/person-${language}`);
  const card = page.locator("[data-part=own-page-card]");
  await card.getByRole("button", { name: say("cvBuild.card.yes") }).click();
  await shown(button(page, say("cvBuild.page.continue")), { timeout: STEP_MS });
  await button(page, say("cvBuild.page.continue")).click();
  await button(page, say("import.stop")).click();
  await shown(words(page, say("import.given.stopped")), { timeout: STEP_MS });
  await picture("stopped");
  await button(page, say("import.given.find")).click();
  await shown(words(page, say("import.given.nothing")), { timeout: STEP_MS });
  assert.equal(
    await button(page, say("import.given.find")).count(),
    0,
    "one button reads it again",
  );
  await picture("nothing-found");
  await button(page, say("import.given.findAgain")).click();
  await shown(button(page, say("import.given.save")), { timeout: STEP_MS });
}

/** An end the page does not write waits for the person's word before Save takes it. */
async function saysWhenItEnded({ page, say, picture }: Way) {
  await button(page, say("import.given.save")).click();
  const asked = page.locator("[data-part=end-asked]");
  await shown(asked.getByText(say("import.given.endNeeded")), { timeout: STEP_MS });
  const inSight = await asked.evaluate((node) => {
    const { top, bottom } = node.getBoundingClientRect();
    return top >= 0 && bottom <= window.innerHeight && node.contains(document.activeElement);
  });
  assert.ok(inSight, "Save leads to the question it waits for");
  await picture("end-asked");
  await asked.getByRole("radio", { name: say("import.given.endNow") }).click();
  await button(page, say("import.given.save")).click();
  await shown(words(page, say("cvBuild.offer.title")), { timeout: STEP_MS });
}

/** With nothing to ask it says so, and Start again asks before it forgets. */
async function endsWithNone({ page, say, picture }: Way) {
  await button(page, say("cvBuild.startOver")).click();
  await shown(page.getByRole("alertdialog").getByText(say("cvBuild.startOverBody")));
  await picture("start-again");
  await page.getByRole("button", { name: say("cvBuild.startOverKeep") }).click();
  await button(page, say("cvBuild.offer.ask")).click();
  await shown(words(page, say("cvBuild.done.none")), { timeout: STEP_MS });
  await picture("no-questions");
  const setup = () =>
    page.evaluate(async () => (await window.applycalm.getSettings()).settings.setup);
  assert.equal(await setup(), "cvs", "building a CV is a part of the set-up");
  await link(page, say("cvBuild.done.setup")).click();
  await shown(page.locator('[data-screen="setup/preferences"]'), { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, each page that can't be read and each run that gave nothing leads on, from the set-up and back`,
    LIMIT,
    async () => {
      const userData = freshFolder(`cv-build-states-${language}`);
      const say = messagesOf(language);
      const { host } = new URL(forms.pageUrl("employer"));
      scriptTurns(userData, [
        { calls: [], waits: true },
        { calls: [] },
        pageTurnOf(language, host, { endDate: "2024", phone: true }),
        { calls: [{ name: "ac_cv_ask", arguments: { questions: [] } }] },
      ]);
      const settings = { language, appearance: LOOK[language], setup: "cvs" } as const;
      const app = await startApp(userData, settings, { siteHere: "www.linkedin.com" });
      const { page } = app;
      const way: Way = { app, page, say, language, picture: pictures(page, language) };
      try {
        await setPageSize(page, WINDOW);
        await goTo(page, "#setup/cvs");
        await shown(link(page, say("cvBuild.build")), { timeout: STEP_MS });
        await way.picture("setup");
        await link(page, say("cvBuild.build")).click();
        await button(page, say("cvBuild.start.pageGo")).click();
        await refuses(way);
        await triesAgain(way);
        await saysWhenItEnded(way);
        await endsWithNone(way);
      } finally {
        await app.close();
      }
    },
  );

const FORM = forms.pageUrl("greenhouse");

/** Leaves the application that found no CV for the page that builds one. */
async function leavesFor({ page, say, picture }: Way): Promise<string> {
  await send(page, say, forms.pageUrl("employer"));
  const card = await siteCard(page, say, FORM);
  await card.getByRole("button", { name: say("site.confirm") }).click();
  await shown(page.getByText(say("run.ended.noCv")), { timeout: STEP_MS });
  await shown(link(page, say("cvBuild.build")));
  assert.equal(
    await main(page)
      .getByRole("button", { name: say("run.tryAgain") })
      .count(),
    0,
  );
  await picture("application-no-cv");
  const application = new URL(page.url()).hash;
  await link(page, say("cvBuild.build")).click();
  await button(page, say("cvBuild.start.nothingGo")).click();
  return application;
}

/** Answers the first two of the four questions and skips the others. */
async function answersTwo({ page, say, picture }: Way) {
  const box = page.getByLabel(say("cvBuild.asks.answer"));
  await shown(words(page, say("cvBuild.asks.contact")), { timeout: STEP_MS });
  await picture("opening-question");
  await box.fill("Rana Example, rana@example.com, Leeds");
  // A look at another page loses nothing of a begun answer.
  const here = new URL(page.url()).hash;
  await goTo(page, "#profile");
  await shown(page.locator('[data-screen="profile"]'), { timeout: STEP_MS });
  await goTo(page, here);
  await shown(words(page, say("cvBuild.asks.contact")), { timeout: STEP_MS });
  assert.equal(await box.inputValue(), "Rana Example, rana@example.com, Leeds");
  await button(page, say("cvBuild.asks.next")).click();
  await shown(words(page, say("cvBuild.asks.work")), { timeout: STEP_MS });
  await box.fill(
    "I was a Shop assistant at Harbor Books from 2018 to 2020. I ran the children's corner.",
  );
  await button(page, say("cvBuild.asks.next")).click();
  await shown(words(page, say("cvBuild.asks.study")), { timeout: STEP_MS });
  await button(page, say("cvBuild.asks.skip")).click();
  await shown(words(page, say("cvBuild.asks.skills")), { timeout: STEP_MS });
  await button(page, say("cvBuild.asks.skip")).click();
  await shown(button(page, say("cvBuild.answers.make")), { timeout: STEP_MS });
}

void test(
  "with nothing to start from, four questions make a CV for the application that waits, also after a failed run",
  LIMIT,
  async () => {
    const userData = freshFolder("cv-build-nothing");
    const say = messagesOf("en");
    scriptTurns(userData, [
      { calls: firstTurnCalls(FORM) },
      { calls: [], failsWith: "The made-up provider went away." },
      openingTurnOf(say("cvBuild.yourAnswers")),
    ]);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const { page } = app;
    const picture = pictures(page, "en");
    const way: Way = { app, page, say, language: "en", picture };
    try {
      await setPageSize(page, WINDOW);
      const application = await leavesFor(way);
      await answersTwo(way);
      await picture("opening-answers");
      await button(page, say("cvBuild.answers.make")).click();
      // The failure keeps the answers, and says how to go on.
      const again = button(page, say("import.given.findAgain"));
      await shown(again, { timeout: STEP_MS });
      await picture("failed");
      await again.click();
      await shown(button(page, say("import.given.save")), { timeout: STEP_MS });
      await picture("opening-review");
      await button(page, say("import.given.save")).click();
      await shown(button(page, say("cvBuild.offer.finish")), { timeout: STEP_MS });
      await button(page, say("cvBuild.offer.finish")).click();
      await shown(words(page, say("cvBuild.done.title")), { timeout: STEP_MS });
      await picture("done-for-application");
      await link(page, say("cvBuild.done.application")).click();
      await until("the application again", () =>
        new URL(page.url()).hash === application ? true : undefined,
      );
      // The application names the CV and offers to go on.
      await shown(page.getByText(/First CV/u).first(), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

after(() => {
  neverInFront();
});
