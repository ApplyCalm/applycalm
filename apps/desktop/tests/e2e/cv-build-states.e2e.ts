// What the page that builds a CV says where something stands in the way, in the real app
// (ARCHITECTURE §7, step 1): a page that can't be read, another agent by now, a run that was stopped
// or found nothing, an end nobody wrote, and no questions. It begins in the set-up and leads back.
// The AI is a scripted stand-in, and the pages are made-up ones of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts cv-build-states
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import type { SettingsChange } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { pageTurnOf } from "./cv-build-steps.ts";
import {
  button,
  link,
  LOOK,
  picturesIn,
  readPress,
  type Way,
  WINDOW,
  words,
} from "./cv-build-way.ts";
import { scriptTurns } from "./find-jobs-steps.ts";
import { messagesOf } from "./messages.ts";
import { opens } from "./profile-steps.ts";
import { goTo } from "./sign-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const pictures = picturesIn("cv-build-states");

/** Changes Settings behind the page's back, as a phone does. */
const elsewhere = (page: Page, change: SettingsChange) =>
  page.evaluate((to) => window.applycalm.changeSettings(to), change);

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
  const yes = card.getByRole("button", { name: say("cvBuild.card.yes") });
  await shown(yes, { timeout: STEP_MS });
  // Another window or a phone names another agent, and the next card names that one.
  await elsewhere(page, { cliModel: "claude/opus" });
  await yes.click();
  await shown(words(page, say("cvBuild.page.refused.agentChanged")), { timeout: STEP_MS });
  await readPress(page).click();
  await shown(card.getByText(/Claude/u), { timeout: STEP_MS });
  await page.evaluate(() => window.applycalm.chooseCodexAccount(null));
  await yes.click();
  await shown(words(page, say("cvBuild.page.refused.agentChanged")), { timeout: STEP_MS });
  await readPress(page).click();
  await yes.click();
  await shown(words(page, say("cvBuild.page.kept"), false), { timeout: STEP_MS });
  // The set-up leads back to what is begun there.
  await goTo(page, "#setup/cvs");
  await shown(words(page, say("cvBuild.elsewhereBuild")), { timeout: STEP_MS });
  await picture("setup-begun");
  await link(page, say("cvBuild.elsewhereOpen")).click();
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
  // Its text has left the computer by now, so the page says that no more.
  await button(page, say("import.given.backToPage")).click();
  await shown(button(page, say("cvBuild.page.continue")), { timeout: STEP_MS });
  assert.equal(await words(page, say("cvBuild.page.kept"), false).count(), 0);
  await button(page, say("cvBuild.page.continue")).click();
  await shown(button(page, say("import.given.save")), { timeout: STEP_MS });
}

/** An end the page does not write waits for the person's word before Save takes it. */
async function saysWhenItEnded({ page, say, language, picture }: Way) {
  await button(page, say("import.given.save")).click();
  const asked = page.locator("[data-part=end-asked]");
  await shown(asked.getByText(say("import.given.endNeeded")), { timeout: STEP_MS });
  await shown(asked.getByText(say("import.given.endAskEarly"), { exact: true }));
  const inSight = await asked.evaluate((node) => {
    const { top, bottom } = node.getBoundingClientRect();
    return top >= 0 && bottom <= window.innerHeight && node.contains(document.activeElement);
  });
  assert.ok(inSight, "Save leads to the question it waits for");
  await picture("end-asked");
  // The agent's year is before the start, so it is no choice, and the person can write their own.
  assert.equal(await asked.getByRole("radio").count(), 2);
  await asked.getByRole("radio", { name: say("import.given.endOtherAlone") }).click();
  const year = asked.getByLabel(say("import.given.endYear"));
  await year.fill("2019");
  await button(page, say("import.given.save")).click();
  await shown(asked.getByText(say("import.given.endBeforeStart")), { timeout: STEP_MS });
  await year.fill(language === "ar" ? "٢٠٢٣" : "2023");
  await shown(asked.getByText(say("import.given.endBeforeStart")), { state: "hidden" });
  await picture("end-year");
  await button(page, say("import.given.save")).click();
  await shown(words(page, say("cvBuild.offer.title")), { timeout: STEP_MS });
}

/** With nothing to ask it says so, and Start again asks before it forgets. */
async function endsWithNone({ page, say, picture }: Way) {
  await button(page, say("cvBuild.startOver")).click();
  await shown(page.getByRole("alertdialog").getByText(say("cvBuild.startOverBody")));
  await picture("start-again");
  await page.getByRole("button", { name: say("cvBuild.startOverKeep") }).click();
  await elsewhere(page, { codexModel: "made-up-model" });
  await button(page, say("cvBuild.offer.ask")).click();
  await shown(words(page, say("cvBuild.offer.changed")), { timeout: STEP_MS });
  await button(page, say("cvBuild.offer.again")).click();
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
        pageTurnOf(language, host, { endDate: "2019", phone: true }),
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

after(() => {
  neverInFront();
});
