// "Tailor with two models" (docs/T3_FEATURES.md, row 36): one press on the CV card has two agents
// tailor one CV, each in its own application. The person reads the two versions side by side, keeps
// one, and deletes the second application or keeps both.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import { appearIn } from "./appear.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot, importCvs, toFitCard } from "./fit-steps.ts";
import {
  cvCard,
  FORK,
  notice,
  opens,
  OTHER_SUMMARY,
  sidebarRow,
  SUMMARY,
  turnsWith,
} from "./fork-steps.ts";
import { JOB, shownId, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
// Pictures of each step, kept in apps/desktop/dist/e2e/two-models for the owner.
const shots = join(import.meta.dirname, "../../dist/e2e/two-models");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const WIDE = { width: 1280, height: 768 };
const SMALL = { width: 960, height: 640 };
const [WORK] = ACCOUNTS;

/** Takes the page as it stands in both looks, and in the smallest window. */
async function pictures(page: Page, name: string): Promise<void> {
  for (const appearance of ["dark", "light"] as const) {
    await appearIn(page, appearance);
    for (const [size, end] of [
      [WIDE, ""],
      [SMALL, "-960"],
    ] as const) {
      await setPageSize(page, size);
      await shown(page.locator("[data-screen]"));
      await attachmentShot(page, join(shots, `${name}-${appearance}${end}.png`));
    }
    await setPageSize(page, WIDE);
  }
}

const dialogOf = (page: Page, title: string) =>
  page.getByRole("dialog", { name: title, exact: true });

/** The app with two Codex accounts, whose agents make two versions of one CV. */
async function twoAccounts(language: "en" | "ar") {
  if (WORK === undefined) throw new Error("The preview has no Work account");
  const userData = freshFolder(`two-models-${language}`);
  mkdirSync(join(userData, "codex-accounts", WORK.id, "home"), { recursive: true, mode: 0o700 });
  const turns = turnsWith(language, FORM, []);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  const codexAccounts = [{ id: WORK.id, name: WORK.name }];
  const app = await startApp(userData, { language, appearance: "light", codexAccounts });
  return { ...app, userData, work: WORK };
}

/** The person picks the second agent, reads who gets the details and the site, and starts both. */
async function startsBoth(page: Page, say: Say, language: string, work: string) {
  const fit = await toFitCard(page, say, { link: FORM, form: FORM });
  await fit.getByRole("button", { name: say("twoModels.open") }).click({ timeout: STEP_MS });
  const dialog = dialogOf(page, say("twoModels.title"));
  await shown(dialog);
  await shown(page.locator("[data-part=browser] [data-part=page]"), { state: "detached" });
  await shown(dialog.getByText(say("settings.providers.codexSharing")));
  await shown(dialog.getByText(new URL(FORM).hostname, { exact: true }));
  // The press confirms this one form for the copy, so its whole address is there to read.
  const address = dialog.getByRole("region", { name: say("site.address") });
  assert.equal(await address.textContent(), FORM);
  const start = dialog.getByRole("button", { name: say("twoModels.start") });
  const picker = (label: string) => dialog.getByRole("group", { name: label });
  const [one, two] = [picker(say("twoModels.first")), picker(say("twoModels.second"))];
  assert.equal((await one.boundingBox())?.y, (await two.boundingBox())?.y, "side by side");
  await shown(dialog.getByText(say("twoModels.same")));
  assert.equal(await start.isDisabled(), true);
  await two.locator("[data-part=agent-picker]").click();
  const menu = page.locator("[data-part=agent-popup]");
  await menu.getByRole("option", { name: work }).click({ timeout: STEP_MS });
  await page.keyboard.press("Escape");
  await shown(menu, { state: "detached" });
  await shown(dialog.getByText(say("twoModels.same")), { state: "detached" });
  await pictures(page, `${language}-start`);
  await start.click();
  await shown(dialog, { state: "detached" });
}

const accountsUsed = (page: Page, id: string) =>
  page.evaluate(async (application) => {
    const { runs } = await window.applycalm.getJob(application);
    return runs.flatMap(({ events }) =>
      events.flatMap((event) => (event.kind === "agentUsed" ? [event.account] : [])),
    );
  }, id);

/** Both versions come one after the other, and each application's card leads to the two. */
async function bothMade(page: Page, say: Say, work: string) {
  const origin = shownId(page);
  const compare = cvCard(page, say).getByRole("button", { name: say("twoModels.compare") });
  await shown(cvCard(page, say).getByText(SUMMARY), { timeout: STEP_MS });
  await shown(compare, { timeout: STEP_MS });
  await sidebarRow(page, FORK).click();
  await shown(cvCard(page, say).getByText(OTHER_SUMMARY), { timeout: STEP_MS });
  const fork = shownId(page);
  assert.notEqual(fork, origin);
  assert.equal((await accountsUsed(page, origin)).at(-1), null);
  assert.deepEqual(await accountsUsed(page, fork), [work]);
  // The site was confirmed with the press, and the form still waits for the person.
  await shown(page.getByText(say("site.confirmed")));
  assert.equal(await page.getByRole("button", { name: say("site.confirm") }).count(), 0);
  assert.equal(await notice(page).count(), 0);
  return { origin, fork };
}

/** Opens the two versions side by side from the application on show. */
async function compares(page: Page, say: Say) {
  await cvCard(page, say)
    .getByRole("button", { name: say("twoModels.compare") })
    .click();
  const dialog = dialogOf(page, say("twoModels.compareTitle"));
  const first = dialog.getByRole("region", { name: JOB.role, exact: true });
  const second = dialog.getByRole("region", { name: FORK, exact: true });
  await shown(first.getByText(SUMMARY), { timeout: STEP_MS });
  await shown(second.getByText(OTHER_SUMMARY));
  assert.equal(await dialog.getByRole("switch").count(), 0);
  const keep = (name: string) =>
    dialog.getByRole("button", { name: say("twoModels.keepNamed", { name: isolated(name) }) });
  return { dialog, keep };
}

const kept = (page: Page, say: Say) => dialogOf(page, say("twoModels.keptTitle"));

/** Keeping the first one's changes nothing there, and Keep both leaves the fork. */
async function keepsBoth(page: Page, say: Say, origin: string) {
  const { keep } = await compares(page, say);
  await keep(JOB.role).click();
  const asked = kept(page, say);
  await shown(asked.getByText(say("twoModels.keptFirst", { name: isolated(JOB.role) })));
  await asked.getByRole("button", { name: say("twoModels.keepBoth") }).click();
  await shown(asked, { state: "detached" });
  assert.equal(shownId(page), origin);
  await shown(cvCard(page, say).getByText(SUMMARY));
  await shown(sidebarRow(page, FORK));
}

/** The second version takes the place of the first one's, and its application goes in one press. */
async function keepsSecond(page: Page, say: Say, origin: string, language: string) {
  const { keep } = await compares(page, say);
  await pictures(page, `${language}-compare`);
  await keep(FORK).click();
  const asked = kept(page, say);
  await shown(asked.getByText(say("twoModels.keptFork", { name: isolated(JOB.role) })), {
    timeout: STEP_MS,
  });
  await pictures(page, `${language}-kept`);
  await asked.getByRole("button", { name: say("twoModels.deleteFork") }).click();
  await shown(asked, { state: "detached" });
  await shown(sidebarRow(page, FORK), { state: "detached", timeout: STEP_MS });
  assert.equal(shownId(page), origin);
  const card = cvCard(page, say);
  await shown(card.getByText(OTHER_SUMMARY), { timeout: STEP_MS });
  await shown(card.getByText(say("fork.broughtDeleted")), { timeout: STEP_MS });
  await shown(card.getByRole("button", { name: say("workspace.approveCv") }));
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, two models tailor one CV, and the person keeps one version`,
    LIMIT,
    async () => {
      const { page, userData, work, close } = await twoAccounts(language);
      const say = messagesOf(language);
      try {
        await setPageSize(page, WIDE);
        await importCvs(page);
        await startsBoth(page, say, language, work.name);
        const { origin, fork } = await bothMade(page, say, work.id);
        const told = toldTasks(userData).length;
        const compare = cvCard(page, say).getByRole("button", { name: say("twoModels.compare") });
        await compare.scrollIntoViewIfNeeded();
        await pictures(page, `${language}-ready`);
        await keepsBoth(page, say, origin);
        await opens(page, fork);
        await keepsSecond(page, say, origin, language);
        assert.equal(toldTasks(userData).length, told, "no agent works on what the person kept");
      } finally {
        await close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
