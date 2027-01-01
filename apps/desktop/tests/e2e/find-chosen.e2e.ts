// The ticks, the chips and the one yes of Find jobs where something changes under the person, in the
// real app (ARCHITECTURE §6.6). The AI is a scripted stand-in, and the site is a made-up page of
// this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-chosen
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { type ChosenStarted, FIND_CHANNELS, WISH_MAX } from "../../src/shared/find-jobs.ts";
import { startedSites, startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import {
  drawnFor,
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
import { attachmentShot, importCvs, importTurn } from "./fit-steps.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";
import { toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/find-chosen");
mkdirSync(shots, { recursive: true });

const LIST = forms.pageUrl("jobs-drawn").replace("127.0.0.1", SITE);
startedSites.push(new URL(LIST).origin);
const main = (page: Page) => page.locator("main");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
const holdsKeys = (element: Element) => element === document.activeElement;
const LABEL = "Rust";
/** As the app sets it in its own words, apart from their direction. */
const ISOLATED = `\u2068${LABEL}\u2069`;

/** Words with nothing in them search nothing, and those too long for a chip hold the search back. */
async function searchesWhatIsWritten(page: Page, say: Say) {
  await goTo(page, "#find");
  const search = button(page, say("findJobs.next"));
  assert.ok(await search.isDisabled());
  const box = main(page).getByRole("textbox").first();
  await box.fill(" ; ;");
  assert.ok(await search.isDisabled());
  await box.fill("Map designer");
  await button(page, say("findJobs.add")).click();
  const chip = main(page).getByRole("textbox", { name: say("findJobs.addName") });
  await chip.fill("a".repeat(WISH_MAX + 1));
  await search.click();
  const max = new Intl.NumberFormat("en").format(WISH_MAX);
  await shown(main(page).getByText(say("findJobs.tooLong", { max }), { exact: true }));
  assert.equal(await chip.inputValue(), "a".repeat(WISH_MAX + 1));
  assert.match(page.url(), /#find$/u);
  await chip.press("Escape");
  const add = button(page, say("findJobs.add"));
  assert.ok(await add.evaluate(holdsKeys));
  await add.click();
  await chip.fill("Leeds");
  await chip.press("Enter");
  assert.ok(await add.evaluate(holdsKeys));
  await button(page, say("findJobs.remove", { name: "Leeds" })).click();
  await box.fill(Array.from({ length: 12 }, (_, i) => `Role ${i}`).join("; "));
  await add.click();
  await chip.fill("York");
  await chip.press("Enter");
  await shown(main(page).getByText(say("findJobs.most"), { exact: true }));
  assert.equal(await chip.inputValue(), "York");
  await chip.press("Escape");
  await box.fill("Map designer");
  // A chip that Enter cannot add stays in its field, and a click in the box keeps the keys there.
  await add.click();
  await chip.fill("a".repeat(WISH_MAX + 1));
  await chip.press("Enter");
  await shown(main(page).getByText(say("findJobs.tooLong", { max }), { exact: true }));
  await chip.fill("Leeds");
  await box.click();
  await shown(button(page, say("findJobs.remove", { name: "Leeds" })));
  assert.ok(await box.evaluate(holdsKeys));
  await button(page, say("findJobs.remove", { name: "Leeds" })).click();
}

/** A filter takes the tick off the job it leaves out, and its end does not put it back. */
async function losesTheTick(page: Page, say: Say, titles: readonly string[]) {
  const [first = "", second = ""] = titles;
  for (const title of [first, second]) await jobRow(page, title).getByRole("checkbox").click();
  await main(page).locator("[data-part=list-filter]").click();
  await page
    .getByRole("option")
    .filter({ hasText: say("findJobs.look.hideAll", { label: ISOLATED }) })
    .click();
  const lost = main(page).getByText(say("findJobs.look.tickGone_one", { n: "1" }), { exact: true });
  await shown(lost);
  const chip = say("findJobs.look.out", { label: ISOLATED });
  await button(page, say("findJobs.remove", { name: chip })).click();
  await shown(jobRow(page, second).getByRole("checkbox", { checked: false }));
  await shown(jobRow(page, first).getByRole("checkbox", { checked: true }));
  await shown(lost);
  await jobRow(page, second).getByRole("checkbox").click();
  await shown(lost, { state: "detached" });
}

/** The dialog's one yes, with what the app then answers in place of starting. */
function yesOf(page: Page, say: Say) {
  const says = (words: string) => page.evaluate((said) => console.info(said), words);
  const start = page
    .getByRole("dialog")
    .getByRole("button", { name: say("findJobs.start.yes"), exact: true });
  return {
    start,
    says,
    pressFor: async (answer: ChosenStarted) => {
      await says(ANSWERS + JSON.stringify({ channel: FIND_CHANNELS.start, answer }));
      await start.click();
    },
  };
}

/** While the CVs are read again, nobody picks from the old list or starts with it. */
async function readsTheCvsAgain(page: Page, data: string, say: Say, shot: string) {
  const dialog = page.getByRole("dialog");
  const { start, says, pressFor } = yesOf(page, say);
  const reading = dialog.getByText(say("findJobs.start.cvsLoading"));
  await holdsAnswer(page, data, CHANNELS.listCvs);
  await pressFor({ kind: "cvGone", count: 1 });
  await shown(dialog.getByText(say("findJobs.start.cvGoneMidway_one", { n: "1" })));
  await shown(reading);
  assert.ok(await start.isDisabled());
  const picks = dialog.locator("[data-part=start-cv]");
  assert.ok((await picks.count()) > 0);
  assert.equal(await picks.and(page.locator(":enabled")).count(), 0);
  await attachmentShot(page, join(shots, `${shot}-cv-gone.png`));
  await givesAnswer(page, CHANNELS.listCvs);
  await shown(reading, { state: "detached" });
  assert.ok(await start.isEnabled());
  await says(FAILS + CHANNELS.listCvs);
  await pressFor({ kind: "cvGone", count: 0 });
  await shown(dialog.getByText(say("findJobs.start.cvsFailed")));
  assert.ok(await start.isDisabled());
  await attachmentShot(page, join(shots, `${shot}-cvs-failed.png`));
  await holdsAnswer(page, data, CHANNELS.listCvs);
  await dialog.getByRole("button", { name: say("run.tryAgain") }).click();
  await shown(reading);
  assert.ok(await start.isDisabled());
  await givesAnswer(page, CHANNELS.listCvs);
  await shown(start.and(page.locator(":enabled")));
}

/** A press that ends midway says how many had started, and those count with the next press. */
async function endsMidway(page: Page, data: string, language: Language, name: string) {
  const say = messagesOf(language);
  const formOf = (many: number) => new Intl.PluralRules(language).select(many);
  await main(page).locator("footer").getByRole("button").click();
  const dialog = page.getByRole("dialog");
  const { start, says, pressFor } = yesOf(page, say);
  await shown(start.and(page.locator(":enabled")));
  await says(`${FAILS}${FIND_CHANNELS.start}`);
  await start.click();
  await shown(dialog.getByText(say("findJobs.start.failed")));
  await readsTheCvsAgain(page, data, say, name);
  // One that fails before it starts any more still says how many had.
  await says(`${FAILS}${FIND_CHANNELS.start}`);
  await start.click();
  const midway = (many: number) =>
    dialog.getByText(say(`findJobs.start.failedMidway_${formOf(many)}`, { n: `${many}` }));
  await shown(midway(1));
  await pressFor({ kind: "failed", count: 1 });
  await shown(midway(2));
  await attachmentShot(page, join(shots, `${name}-failed-midway.png`));
  // One that fails once the last job has started leaves nothing to start.
  await pressFor({ kind: language === "en" ? "started" : "failed", count: 1 });
  const begun = page.locator("[data-part=begun]");
  await shown(begun, { timeout: STEP_MS });
  await shown(begun.getByText(say(`findJobs.look.inLine_${formOf(3)}`, { n: "3" })));
}

for (const { language, appearance } of [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
] as const satisfies readonly { language: Language; appearance: string }[]) {
  void test(
    `in ${language}, a tick, a chip and a yes hold while the list changes`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`find-chosen-${language}`);
      const jobs = drawnFor(language).map((job, at) =>
        at === 1
          ? {
              ...job,
              facts: [{ label: LABEL, kind: "must" as const, quote: "Rust, and map tiles." }],
            }
          : { ...job, verdict: "good" as const },
      );
      scriptTurns(userData, [importTurn(language), listedTurn(jobs, []), judgedTurn(jobs)]);
      const app = await startApp(
        userData,
        { language, appearance },
        { siteHere: SITE, main: join(import.meta.dirname, "limit-main.ts") },
      );
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 760 });
        await importCvs(page);
        if (language === "en") await searchesWhatIsWritten(page, say);
        await savePerson(page, language);
        await page.goto("applycalm://app/index.html#find/new");
        await openList(page, say, LIST);
        await pressAndAgree(page, say);
        const titles = jobs.map(({ title }) => title);
        await shown(jobRow(page, titles[1] ?? "").getByText("Asks for Rust"), { timeout: STEP_MS });
        await losesTheTick(page, say, titles);
        await jobRow(page, titles[2] ?? "")
          .getByRole("checkbox")
          .click();
        await endsMidway(page, userData, language, `${language}-${appearance}`);
        assert.equal(toldTasks(userData).length, 3);
      } finally {
        await app.close();
      }
    },
  );
}

after(() => {
  neverInFront();
});
