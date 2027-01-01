// The CV of an application of another computer, from this one (ARCHITECTURE §8), with two real apps:
// the person picks a CV, turns a change off, comments on one, sees the file as it would go, stops
// the agent, has it try again and approves the changes that come back. For another job they pick a CV
// that is gone by then, and skip it. The AI is the scripted stand-in.
// Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts other-cv
import assert from "node:assert/strict";
import { readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { handoff, read, SUMMARY } from "./fill-steps.ts";
import { FIT_TURN, importTurn, REASONS } from "./fit-steps.ts";
import { firstTurnCalls, toldData } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import {
  adds,
  type Both,
  computerWith,
  dialog,
  inside,
  nameOf,
  otherOne,
  part,
  starts,
} from "./other-computer-steps.ts";
import { press } from "./phone-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const SKIPPED = forms.pageUrl("lever");
const FORM = forms.pageUrl("greenhouse");
const LINE = "Built the WebGL map renderer couriers read in 12 cities.";
const WORDS = {
  en: { comment: "Shorter, please.", more: "Name the city.", revised: "Builds map renderers." },
  ar: { comment: "أقصر من فضلك.", more: "اذكر المدينة.", revised: "تبني محركات الخرائط." },
};

const proposing = (summary: string, more: readonly object[] = []) => ({
  calls: [
    {
      name: "ac_resume_propose_diff",
      arguments: { patches: [{ kind: "replace_summary", text: summary, cites: [1] }, ...more] },
    },
  ],
});
const REWRITTEN = { kind: "rewrite_bullet", entry: 1, bullet: 0, text: LINE, cites: [1] };

const turnsOf = (language: "en" | "ar") => [
  importTurn(language),
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  proposing(SUMMARY, [REWRITTEN]),
  // The turn that reads the comments works until the person stops it.
  { calls: [], waits: true },
  proposing(WORDS[language].revised),
  { calls: [read, handoff("ready_to_submit", "Read the form, then submit.")] },
  { calls: firstTurnCalls(SKIPPED) },
  FIT_TURN,
];

/** The fit card of the application with the link `form`, whose site the person confirms here. */
async function toFit(both: Both, form: string) {
  const { page, say } = both;
  await page
    .getByRole("navigation")
    .getByRole("link", { name: nameOf(say) })
    .click();
  const row = await starts(both, form);
  await row.getByRole("link").click();
  await press(page, say("site.confirm"));
  const fit = part(page)
    .locator("article")
    .filter({ hasText: say("fit.title") });
  await shown(fit.getByText(REASONS[0] ?? ""), { timeout: STEP_MS });
  return fit;
}

/** The person picks the CV "Maps", and finds it picked after a look at the list. */
async function picksCv(page: Page, say: Say, fit: Locator): Promise<void> {
  const maps = fit.getByRole("radio", { name: "Maps" });
  assert.equal(await maps.isChecked(), false);
  await maps.click();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: nameOf(say) })
    .click();
  await shown(fit, { state: "detached" });
  const row = part(page)
    .locator("li[data-application]")
    .filter({ hasText: say("waiting.fit") });
  await row.getByRole("link").click();
  await shown(maps, { timeout: STEP_MS });
  assert.equal(await maps.isChecked(), true);
}

/** The CV the person picked is removed on the other computer before they press Tailor and fill. No
 * other CV goes in its place. */
async function picksGone({ page, home, say }: Both, fit: Locator, folder: string): Promise<void> {
  await fit.getByRole("radio", { name: "Maps" }).click();
  await home.page.evaluate(() => window.applycalm.removeCv("1"));
  const tailor = fit.getByRole("button", { name: say("fit.tailor"), exact: true });
  await tailor.click();
  await shown(part(page).getByText(say("other.told.notTaken", { computer: inside(say) })));
  await shown(fit.getByText(say("fit.pickedGone"), { exact: true }));
  assert.deepEqual([await fit.getByRole("radio").count(), await tailor.isDisabled()], [1, true]);
  // The refusal is the one error there, which the end of the test would else fail on.
  const log = join(folder, "logs", "errors.log");
  const [, ...said] = readFileSync(log, "utf8").trim().split("\n");
  assert.deepEqual(said, ["{ id: 1, _tag: 'CvNotFound' }"]);
  renameSync(log, join(folder, "expected.log"));
}

/** Skip asks first, and then says where the application went on the other computer. */
async function skips(both: Both, fit: Locator): Promise<void> {
  const { page, home, say } = both;
  const skip = fit.getByRole("button", { name: say("fit.skip"), exact: true });
  const asks = page.getByRole("alertdialog");
  await skip.click();
  await shown(asks.getByText(say("other.skip.help", { computer: inside(say) })));
  await asks.getByRole("button", { name: say("commands.cancel"), exact: true }).click();
  await shown(asks, { state: "detached" });
  await skip.click();
  await asks.getByRole("button", { name: say("fit.skip"), exact: true }).click();
  await shown(part(page).getByText(say("other.skip.done"), { exact: true }));
  const statuses = await home.page.evaluate(async () =>
    (await window.applycalm.listApplications()).map(({ status }) => status),
  );
  assert.equal(statuses.filter((status) => status === "archived").length, 1);
}

/** The line of the CV's card whose change has `text`. */
const change = (page: Page, text: string) => part(page).locator("li").filter({ hasText: text });

/** The person turns one change off and comments on the other. */
async function reviews(page: Page, say: Say, comment: string): Promise<void> {
  const summary = change(page, SUMMARY);
  await shown(summary, { timeout: STEP_MS });
  await shown(part(page).getByText(say("other.cv.onlyChangesSee")));
  const keeps = change(page, LINE).getByRole("switch");
  await keeps.click();
  assert.equal(await keeps.isChecked(), false);
  await summary.getByRole("button", { name: say("cv.comment"), exact: true }).click();
  await page.keyboard.type(comment);
  await page.keyboard.press("ControlOrMeta+Enter");
  await shown(summary.locator("[data-comment]").getByText(comment, { exact: true }));
}

/** The pages of the file come from the other computer, with the changes as they stand here. */
async function seesFile(page: Page, say: Say): Promise<void> {
  await press(page, say("other.pages.see"));
  const file = dialog(page, say("cv.file"));
  const first = file.getByRole("img").first();
  await shown(first, { timeout: STEP_MS });
  const text = (await first.getAttribute("alt")) ?? "";
  assert.ok(text.includes(SUMMARY.slice(0, 20)) && !text.includes("WebGL map renderer"), text);
  // A picture that failed to load keeps its box and its words, and has no size of its own.
  assert.ok(await first.evaluate((img) => img instanceof HTMLImageElement && img.naturalWidth > 0));
  await file.getByRole("button", { name: say("pdf.close"), exact: true }).click();
  await shown(file, { state: "detached" });
}

const isMain = (button: Locator) => button.evaluate((found) => found.matches(".bg-action"));

/** An open file goes once the other computer changes what Approve CV sends. In a script that many
 * sites misread in a PDF, a Word file goes, and the dialog says so. */
async function fileIsOver({ page, home, say }: Both, language: "en" | "ar"): Promise<void> {
  await press(page, say("other.pages.see"));
  const file = dialog(page, say("cv.file"));
  await shown(file.getByRole("img").first(), { timeout: STEP_MS });
  const word = file.getByText(say("other.pages.word"), { exact: true });
  assert.equal(await word.count(), language === "ar" ? 1 : 0);
  // The card is itself in a line of that page's list, so its own line is the last.
  await home.page.locator("li").filter({ hasText: LINE }).last().getByRole("switch").click();
  const over = say("other.pages.over", { computer: inside(say) });
  await shown(file.getByText(over, { exact: true }), { timeout: STEP_MS });
  assert.equal(await file.getByRole("img").count(), 0);
  await file.getByRole("button", { name: say("pdf.close"), exact: true }).click();
  await shown(file, { state: "detached" });
}

/** While a comment is not sent, Try again waits, as the changes it is on would go with it. */
async function commentsFirst(page: Page, say: Say, again: Locator, more: string): Promise<void> {
  const line = change(page, LINE);
  await line.getByRole("button", { name: say("cv.comment"), exact: true }).click();
  await page.keyboard.type(more);
  await shown(part(page).getByText(say("other.cv.sendFirst"), { exact: true }));
  const send = part(page).getByRole("button", { name: say("cv.sendComments"), exact: true });
  assert.deepEqual([await again.isDisabled(), await isMain(send)], [true, true]);
  await line.getByRole("button", { name: say("cv.commentCancel"), exact: true }).click();
  await shown(part(page).getByText(say("cv.unansweredTryAgain")));
}

/** The person sends the comment and stops the agent before it answers. Its card then says so and has
 * the one main button, Try again, which sends the comment again. */
async function stops(page: Page, say: Say, comment: string): Promise<Locator> {
  const summary = change(page, SUMMARY);
  await press(page, say("cv.sendComments"));
  await shown(part(page).getByText(say("cv.revising")), { timeout: STEP_MS });
  const sent = summary.locator("[data-comment]").filter({ hasText: comment });
  await shown(sent.getByText(say("other.cv.commentSent"), { exact: true }));
  assert.equal(await part(page).getByRole("switch").count(), 0);
  await press(page, say("composer.stop"));
  const again = part(page).getByRole("button", { name: say("run.tryAgain"), exact: true });
  await shown(again, { timeout: STEP_MS });
  const approve = part(page).getByRole("button", { name: say("workspace.approveCv"), exact: true });
  await shown(approve);
  await shown(sent);
  assert.deepEqual([await isMain(again), await isMain(approve)], [true, false]);
  assert.equal(await part(page).getByText(say("cv.unansweredTryAgain")).count(), 1);
  return again;
}

for (const language of ["en", "ar"] as const)
  void test(`in ${language}, the CV of another computer's application`, LIMIT, async () => {
    const name = `other-cv-${language}`;
    const [there, here] = await Promise.all([
      computerWith(name, language, turnsOf(language)),
      otherOne(name, language),
    ]);
    const { app: home, say, folder } = there;
    const { page } = here;
    const both = { page, home, say };
    const { comment, more, revised } = WORDS[language];
    try {
      await adds(page, home.page, say, folder);
      await page.goto("applycalm://app/index.html#workspace/new");
      await picksCv(page, say, await toFit(both, FORM));
      await press(page, say("fit.tailor"));
      await reviews(page, say, comment);
      await seesFile(page, say);
      const again = await stops(page, say, comment);
      await fileIsOver(both, language);
      await commentsFirst(page, say, again, more);
      await again.click();
      await shown(change(page, revised), { timeout: STEP_MS });
      assert.ok(
        toldData(folder)
          .at(-1)
          ?.includes(`"comment":${JSON.stringify(comment)}`),
      );
      await press(page, say("workspace.approveCv"));
      await shown(part(page).getByText(say("other.there.readyHere")), { timeout: STEP_MS });
      const chose = part(page)
        .locator("li")
        .filter({ hasText: say("other.past.choseCv") });
      await shown(chose.getByText("Maps", { exact: true }));
      await shown(part(page).getByText(say("other.past.savedCv")));

      const fit = await toFit(both, SKIPPED);
      await picksGone(both, fit, folder);
      await skips(both, fit);
      assert.equal(forms.requests.filter(({ submit }) => submit).length, 0);
    } finally {
      await Promise.all([here.close(), home.close()]);
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
