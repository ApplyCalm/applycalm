// The CV of an application of another computer, from this one (ARCHITECTURE §8), with two real apps:
// the person skips one job, and for another picks a CV, turns a change off, comments on one, sees
// the file as it would go, stops the agent, has it try again and approves the changes that come
// back. The AI is the scripted stand-in.
// Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts other-cv
import assert from "node:assert/strict";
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
  en: { comment: "Shorter, please.", revised: "Builds map renderers." },
  ar: { comment: "أقصر من فضلك.", revised: "تبني محركات الخرائط." },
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
  { calls: firstTurnCalls(SKIPPED) },
  FIT_TURN,
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  proposing(SUMMARY, [REWRITTEN]),
  // The turn that reads the comments works until the person stops it.
  { calls: [], waits: true },
  proposing(WORDS[language].revised),
  { calls: [read, handoff("ready_to_submit", "Read the form, then submit.")] },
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

/** Skip asks first, and then says where the application went on the other computer. */
async function skips(both: Both): Promise<void> {
  const { page, home, say } = both;
  const fit = await toFit(both, SKIPPED);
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
  assert.deepEqual(statuses, ["archived"]);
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
  assert.ok(await first.evaluate((img) => img instanceof HTMLImageElement && img.complete));
  await file.getByRole("button", { name: say("pdf.close"), exact: true }).click();
  await shown(file, { state: "detached" });
}

const isMain = (button: Locator) => button.evaluate((found) => found.matches(".bg-action"));

/** The person sends the comment and stops the agent before it answers. Its card then says so and has
 * the one main button, which sends the comment again. */
async function stopsAndRetries(page: Page, say: Say, comment: string): Promise<void> {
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
  await again.click();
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
    const { comment, revised } = WORDS[language];
    try {
      await adds(page, home.page, say, folder);
      await page.goto("applycalm://app/index.html#workspace/new");
      await skips(both);

      const fit = await toFit(both, FORM);
      await picksCv(page, say, fit);
      await press(page, say("fit.tailor"));
      await reviews(page, say, comment);
      await seesFile(page, say);
      await stopsAndRetries(page, say, comment);
      await shown(change(page, revised), { timeout: STEP_MS });
      assert.ok(
        toldData(folder)
          .at(-1)
          ?.includes(`"comment":${JSON.stringify(comment)}`),
      );
      await press(page, say("workspace.approveCv"));
      const ready = say("other.there.ready", { computer: inside(say) });
      await shown(part(page).getByText(ready), { timeout: STEP_MS });
      const chose = part(page)
        .locator("li")
        .filter({ hasText: say("other.past.choseCv") });
      await shown(chose.getByText("Maps", { exact: true }));
      await shown(part(page).getByText(say("other.past.savedCv")));
      assert.equal(forms.requests.filter(({ submit }) => submit).length, 0);
    } finally {
      await Promise.all([here.close(), home.close()]);
    }
    neverInFront();
  });
