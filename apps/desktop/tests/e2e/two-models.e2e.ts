// "Tailor with two models" (docs/T3_FEATURES.md, row 36): one press on the CV card has two models
// tailor one CV, each in its own application. The person reads the two versions side by side, keeps
// one, and deletes the copy or keeps both. two-models-states.e2e.ts has what can stand in the way.
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { compact, isolated } from "../../src/renderer/format.ts";
import { HOLD_MS } from "../../src/renderer/workspace/more-menu.ts";
import { LIMIT, openSettings, shown, STEP_MS, watchFront } from "./app.ts";
import { cvCard, notice, opens, sidebarRow } from "./fork-steps.ts";
import { shownId, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  compareDialog,
  copyOf,
  firstVersion,
  keptDialog,
  type Language,
  LUNA,
  namesPage,
  picksSecond,
  pickerOf,
  pictures,
  secondVersion,
  SOL,
  startDialog,
  toFit,
  turnsOf,
  twoAgents,
  usualSize,
  WORDS,
  WORK,
} from "./two-model-steps.ts";
import { awayAfter, PAGE_THERE } from "./waits.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
// Pictures of each step, kept in apps/desktop/dist/e2e/two-models for the owner.
const shots = join(import.meta.dirname, "../../dist/e2e/two-models");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
/** The second model picked in each language, and what its run then says it was. */
const SECOND = {
  en: { name: "Opus", provider: "Claude Code", ran: { account: null, model: "claude/opus" } },
  ar: { name: LUNA.displayName, provider: WORK.name, ran: { account: WORK.id, model: LUNA.model } },
} as const;

/** What the turn of each version says it used. The first tool names its model, the second doesn't. */
const USED = {
  first: { model: SOL.model, tokens: { input: 1000, output: 200 } },
  second: { tokens: { input: 3000, output: 400 } },
} as const;
/** Whom the second turn's counts are of, so by the model the person picked for it. */
const COUNTED = {
  en: { provider: "claude", account: null, model: "opus" },
  ar: { provider: "codex", account: WORK.id, model: LUNA.model },
} as const;

/** Presses `button`, and fails when the employer's page is back within a double click's time. */
async function pressesHeld(page: Page, button: Locator): Promise<void> {
  const away = await awayAfter(page, () => button.click(), PAGE_THERE);
  assert.ok(away >= HOLD_MS - 1, `The page was back after ${away} ms`);
}

/** The same for a button with the page right behind it, where a second press would land on it. */
async function pressesOver(page: Page, button: Locator): Promise<void> {
  const box = await button.boundingBox();
  const pane = await page.locator("[data-part=browser]").boundingBox();
  assert.ok(box !== null && pane !== null);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  assert.ok(x > pane.x && x < pane.x + pane.width && y > pane.y, "it lies over the page");
  await pressesHeld(page, button);
}

/** The person picks the second model, reads who gets the details and the site, and starts both. */
async function startsBoth(page: Page, say: Say, language: Language, fit: Locator) {
  await fit.getByRole("button", { name: say("twoModels.open") }).click({ timeout: STEP_MS });
  const dialog = startDialog(page, say);
  await shown(dialog);
  await shown(page.locator(PAGE_THERE.part), { state: "detached" });
  const start = dialog.getByRole("button", { name: say("twoModels.start") });
  const same = dialog.getByText(say("twoModels.same"));
  // The models stand first, each with its account after it.
  const [one, two] = [pickerOf(page, say, "first"), pickerOf(page, say, "second")];
  await shown(one.getByText(SOL.displayName), { timeout: STEP_MS });
  assert.equal((await one.boundingBox())?.y, (await two.boundingBox())?.y, "side by side");
  await shown(same);
  assert.equal(await start.isDisabled(), true);
  if (language === "ar") {
    // Another account whose own model is the same one gives nothing to compare.
    await picksSecond(page, say, WORK.name);
    await shown(two.getByText(WORK.name));
    await shown(same);
    assert.equal(await start.isDisabled(), true);
  }
  await pictures(page, join(shots, `${language}-same`));
  const { name, provider } = SECOND[language];
  await picksSecond(page, say, provider, name);
  await shown(two.getByText(name, { exact: true }));
  await shown(same, { state: "detached" });
  await shown(dialog.getByText(say("twoModels.cost")));
  const own = say("composer.ownCodex");
  const both = { first: isolated(own), second: isolated(WORK.name) };
  const tells =
    language === "ar"
      ? [say("twoModels.sharingAccounts", both)]
      : [
          say("settings.providers.codexSharing"),
          say("settings.providers.cli.sharing", { name: "Claude Code", vendor: "Anthropic" }),
        ];
  for (const words of tells) await shown(dialog.getByText(words, { exact: true }));
  await shown(dialog.getByText(new URL(FORM).hostname, { exact: true }));
  // The press confirms this one form for the copy, so its whole address is there to read.
  const address = dialog.getByRole("region", { name: say("site.address") });
  assert.equal(await address.textContent(), FORM);
  await pictures(page, join(shots, `${language}-start`));
  await pressesOver(page, start);
}

/** The agents the runs of application `id` were done by. */
const ranOn = (page: Page, id: string) =>
  page.evaluate(async (application) => {
    const { runs } = await window.applycalm.getJob(application);
    return runs.flatMap(({ events }) =>
      events.flatMap((event) =>
        event.kind === "agentUsed" ? [{ account: event.account, model: event.model }] : [],
      ),
    );
  }, id);

/** Both versions come one after the other, each of its own model, and both cards lead to them. */
async function bothMade(page: Page, say: Say, language: Language) {
  const words = WORDS[language];
  const origin = shownId(page);
  const compare = cvCard(page, say).getByRole("button", { name: say("twoModels.compare") });
  await shown(cvCard(page, say).getByText(words.summary), { timeout: STEP_MS });
  await shown(compare, { timeout: STEP_MS });
  await shown(page.getByText(say("fit.chosenTwo"), { exact: true }));
  await sidebarRow(page, copyOf(language)).click();
  await shown(cvCard(page, say).getByText(words.otherSummary), { timeout: STEP_MS });
  const fork = shownId(page);
  assert.notEqual(fork, origin);
  // Nobody picked a model there, so the run names none and Codex used its own.
  assert.deepEqual((await ranOn(page, origin)).at(-1), { account: null, model: null });
  assert.deepEqual(await ranOn(page, fork), [SECOND[language].ran]);
  // The site was confirmed with the press, and the form still waits for the person.
  await shown(page.getByText(say("site.confirmed")));
  assert.equal(await page.getByRole("button", { name: say("site.confirm") }).count(), 0);
  assert.equal(await notice(page).count(), 0);
  return { origin, fork };
}

/** Whom application `id` used, and what for each, of the turns that told their counts. */
const usedFor = (page: Page, id: string) =>
  page.evaluate(async (application) => {
    const { rows } = await window.applycalm.getUsage(0);
    return rows.flatMap(({ application: of, provider, account, model, input, output }) =>
      of === application && input !== null ? [{ provider, account, model, input, output }] : [],
    );
  }, Number(id));

/** The Usage page counts each version for its own application, provider and model. */
async function countsEach(
  page: Page,
  say: Say,
  language: Language,
  { origin, fork }: { origin: string; fork: string },
): Promise<void> {
  const own = { provider: "codex", account: null, model: USED.first.model };
  assert.deepEqual(await usedFor(page, origin), [{ ...own, ...USED.first.tokens }]);
  assert.deepEqual(await usedFor(page, fork), [{ ...COUNTED[language], ...USED.second.tokens }]);
  await openSettings(page, "usage");
  const says = (name: string, tokens: number) =>
    shown(
      page
        .locator("[data-part=usage-breakdown] tbody tr")
        .filter({ has: page.getByText(name, { exact: true }) })
        .getByText(compact(tokens, language), { exact: true }),
    );
  await says(USED.first.model, 1200);
  await says(COUNTED[language].model, 3400);
  const by = say("usage.by.application");
  await page.locator("[data-section=usage]").getByRole("radio", { name: by, exact: true }).click();
  const { role, company } = WORDS[language];
  await says(say("usage.roleAt", { role, company }), 1200);
  await says(say("usage.roleAt", { role: copyOf(language), company }), 3400);
}

const widthOf = async (part: Locator) => (await part.boundingBox())?.width ?? 0;

/** Opens the two versions side by side from the application on show, the first or the copy. */
async function compares(page: Page, say: Say, language: Language, from: "first" | "fork") {
  await cvCard(page, say)
    .getByRole("button", { name: say("twoModels.compare") })
    .click();
  const dialog = compareDialog(page, say);
  const inCopy = from === "fork";
  const places = {
    first: say(inCopy ? "twoModels.original" : "twoModels.here"),
    fork: say(inCopy ? "twoModels.hereCopyNumbered" : "twoModels.copyNumbered", { number: "2" }),
  };
  // Nobody picked a model for the first one, and its run keeps none, so it goes by its account.
  const models = { first: say("twoModels.defaultModel"), fork: SECOND[language].name };
  const named = (which: "first" | "fork") => ({
    model: isolated(models[which]),
    place: places[which],
  });
  const column = (which: "first" | "fork") =>
    dialog.getByRole("region", { name: say("twoModels.versionNamed", named(which)), exact: true });
  await shown(column("first").getByText(WORDS[language].summary), { timeout: STEP_MS });
  await shown(column("fork").getByText(WORDS[language].otherSummary));
  await shown(column("first").getByText(say("composer.ownCodex"), { exact: true }));
  assert.equal(await dialog.getByRole("switch").count(), 0);
  const widths = [await widthOf(column("first")), await widthOf(column("fork"))];
  const ground = await widthOf(dialog.locator("[data-part=ground]"));
  assert.equal(widths[0], widths[1], "the columns are as wide as each other");
  assert.equal(ground, (widths[0] ?? 0) * 2, "both pages lie on one ground");
  const keep = (which: "first" | "fork") =>
    dialog.getByRole("button", { name: say("twoModels.keepNamed", named(which)), exact: true });
  return { dialog, column, keep };
}

/** How many changes a version has, in the words of each language. */
const COUNTS = {
  en: { one: "1 change", two: "2 changes", three: "3 changes" },
  ar: { one: "تغيير واحد", two: "تغييران", three: "3 تغييرات" },
} as const;

/** Turns the change to the card's line `text` off, as the person does before approving. */
async function turnsOff(page: Page, say: Say, text: string): Promise<void> {
  const change = cvCard(page, say).locator("li").filter({ hasText: text });
  await change.getByRole("switch").click();
  await shown(change.getByRole("switch", { checked: false }));
}

/** Presses Delete the moment it is on the page, as the second press of a double click could. */
const deletesAtOnce = (page: Page, name: string) =>
  page.evaluate((label) => {
    const watch = new MutationObserver(() => {
      const button = [...document.querySelectorAll("button")].find(
        ({ textContent }) => textContent.trim() === label,
      );
      if (button === undefined) return;
      watch.disconnect();
      button.click();
      document.documentElement.setAttribute("data-pressed", "");
    });
    watch.observe(document.body, { childList: true, subtree: true });
  }, name);

/** The first one's version stays with the change turned off left out, and so does the copy. */
async function keepsFirst(page: Page, say: Say, language: Language, origin: string) {
  const words = WORDS[language];
  await turnsOff(page, say, words.rewritten);
  const { column, keep } = await compares(page, say, language, "first");
  await shown(column("first").getByText(COUNTS[language].one, { exact: true }));
  await shown(column("first").getByText(say("cv.dropped"), { exact: true }));
  await shown(column("fork").getByText(COUNTS[language].three, { exact: true }));
  await pictures(page, join(shots, `${language}-off`));
  await keep("first").click();
  const asked = keptDialog(page, say);
  const name = isolated(words.role);
  await shown(asked.getByText(say("twoModels.keptFirst", { name })), { timeout: STEP_MS });
  await pictures(page, join(shots, `${language}-kept-first`));
  await pressesHeld(page, asked.getByRole("button", { name: say("twoModels.keepBoth") }));
  assert.equal(shownId(page), origin);
  const card = cvCard(page, say);
  await shown(card.getByText(say("twoModels.keptHere")), { timeout: STEP_MS });
  await shown(card.getByText(words.summary));
  await shown(sidebarRow(page, copyOf(language)));
}

/** The copy's version takes the first one's place as it was read, and the copy goes in one press. */
async function keepsSecond(page: Page, say: Say, language: Language, origin: string) {
  const words = WORDS[language];
  await turnsOff(page, say, words.added);
  const { column, keep } = await compares(page, say, language, "fork");
  await shown(column("fork").getByText(COUNTS[language].two, { exact: true }));
  await deletesAtOnce(page, say("twoModels.deleteFork"));
  await keep("fork").click();
  const asked = keptDialog(page, say);
  const name = isolated(words.role);
  await shown(asked.getByText(say("twoModels.keptFork", { name })), { timeout: STEP_MS });
  await shown(page.locator("html[data-pressed]"));
  await pictures(page, join(shots, `${language}-kept`));
  await shown(asked);
  await pressesOver(page, asked.getByRole("button", { name: say("twoModels.deleteFork") }));
  await shown(sidebarRow(page, copyOf(language)), { state: "detached", timeout: STEP_MS });
  assert.equal(shownId(page), origin);
  const card = cvCard(page, say);
  await shown(card.getByText(words.otherSummary), { timeout: STEP_MS });
  await shown(card.getByText(say("fork.broughtDeleted")), { timeout: STEP_MS });
  await shown(card.getByRole("button", { name: say("workspace.approveCv") }));
  // Exactly the change turned off in the copy is off here.
  const change = card.locator("li").filter({ hasText: words.added });
  await shown(change.getByRole("switch", { checked: false }));
  assert.equal(await card.getByRole("switch", { checked: false }).count(), 1);
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, two models tailor one CV, and the person keeps one version`,
    LIMIT,
    async () => {
      const made = [
        { ...firstVersion(language), usage: [USED.first] },
        { ...secondVersion(language), usage: [USED.second] },
      ];
      const turns = turnsOf(language, { form: FORM, after: made });
      const app = await twoAgents(`two-models-${language}`, language, turns);
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await usualSize(page);
        const fit = await toFit(page, say, language, { link: FORM });
        await namesPage(app, FORM, WORDS[language].role);
        const open = fit.getByRole("button", { name: say("twoModels.open") });
        await open.scrollIntoViewIfNeeded();
        await pictures(page, join(shots, `${language}-card`));
        await startsBoth(page, say, language, fit);
        const { origin, fork } = await bothMade(page, say, language);
        await countsEach(page, say, language, { origin, fork });
        const told = toldTasks(userData).length;
        await opens(page, origin);
        const compare = cvCard(page, say).getByRole("button", { name: say("twoModels.compare") });
        await compare.scrollIntoViewIfNeeded();
        await pictures(page, join(shots, `${language}-ready`));
        const { dialog, column } = await compares(page, say, language, "first");
        await shown(column("first").getByText(COUNTS[language].two, { exact: true }));
        await pictures(page, join(shots, `${language}-compare`));
        await dialog.getByRole("button", { name: say("twoModels.close"), exact: true }).click();
        await keepsFirst(page, say, language, origin);
        await opens(page, fork);
        await keepsSecond(page, say, language, origin);
        assert.equal(toldTasks(userData).length, told, "no agent works on what the person kept");
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
