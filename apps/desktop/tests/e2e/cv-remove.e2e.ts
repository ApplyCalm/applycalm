// Removing a saved CV from its form (PRD, Screens; DESIGN.md, The CVs page): the dialog names it,
// the fit card that proposed it asks for another, and an application keeps the CV it goes out with.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
import { LIMIT, setPageSize, shown, shownAt, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, importCvs, importTurn, LUMEN, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { applicationFolder, assertInOrder, readBack } from "./read-back.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// The dialog and the fit card without its CV, kept in apps/desktop/dist/e2e/cv-remove.
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "cv-remove");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };
/** The line the tailoring turn rewrites, in each language. */
const LINE = {
  en: "Built the renderer that couriers read in 12 cities.",
  ar: "بنيت المحرك الذي يقرؤه السعاة في 12 مدينة.",
};
const turnsIn = (language: "en" | "ar") => [
  importTurn(language),
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  {
    calls: [
      {
        name: "ac_resume_propose_diff",
        arguments: {
          patches: [
            { kind: "rewrite_bullet", entry: 1, bullet: 0, text: LINE[language], cites: [1] },
          ],
        },
      },
    ],
  },
  { calls: [] },
];
const MAPS = { id: "1", name: "Maps" };
const SUPPORT = { id: "2", name: "Support" };

/** Moves to `address` inside the page, as a link of the app does. */
const go = (page: Page, address: string) =>
  page.evaluate((hash) => {
    location.hash = hash;
  }, address);
const cvNames = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.listCvs()).map((cv) => cv.name));

/** Presses Remove CV on the CV's form, and answers with the dialog that names it. */
async function askRemoval(
  page: Page,
  say: Say,
  cv: { readonly id: string; readonly name: string },
) {
  await go(page, `#cv/${cv.id}/edit`);
  await page.getByRole("button", { name: say("cvs.remove") }).click({ timeout: STEP_MS });
  const dialog = page.getByRole("alertdialog", {
    name: say("remove.title", { name: isolated(cv.name) }),
  });
  await shown(dialog.getByText(say("cvs.removeKeeps"), { exact: true }));
  return dialog;
}

/** Removes the CV, and waits for the CVs page it leads to. */
async function removeCv(page: Page, say: Say, cv: { readonly id: string; readonly name: string }) {
  const dialog = await askRemoval(page, say, cv);
  await dialog.getByRole("button", { name: say("remove.confirm") }).click();
  await shown(page.getByRole("button", { name: say("cvs.add") }).first(), { timeout: STEP_MS });
}

const fitCard = (page: Page, say: Say) =>
  page.locator("article").filter({ hasText: say("fit.title") });

/** Chooses Maps on the card whose proposed CV is gone, and approves the file made from it. */
async function applyWithMaps(page: Page, say: Say, shot: string) {
  const card = fitCard(page, say);
  const gone = say("fit.proposedGone", { cv: isolated(SUPPORT.name) });
  await shown(card.getByText(gone, { exact: true }), { timeout: STEP_MS });
  const tailor = card.getByRole("button", { name: say("fit.tailor") });
  assert.equal(await tailor.isDisabled(), true);
  assert.equal(await card.getByRole("radio").count(), 1);
  await page.screenshot({ path: join(shots, shot) });
  await card.getByRole("radio", { name: MAPS.name }).click();
  await tailor.click();
  const approve = page.getByRole("button", { name: say("workspace.approveCv") }).first();
  await approve.click({ timeout: STEP_MS });
  await shown(page.getByText(say("cv.kept"), { exact: true }).first(), { timeout: STEP_MS });
}

/** Opens the application's record from its row in the sidebar. */
async function openRecord(page: Page, say: Say) {
  await page.locator("[data-part=sidebar] nav[aria-labelledby] a").first().press("Shift+F10");
  await page.getByRole("option", { name: say("commands.record"), exact: true }).click();
  const record = page.locator("[data-part=record]");
  await shown(record.getByRole("button", { name: say("record.showCv"), exact: true }), {
    timeout: STEP_MS,
  });
  return record;
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a removed CV leaves the person's CVs, and an application keeps it and its file`,
    LIMIT,
    async () => {
      const appearance = language === "en" ? "light" : "dark";
      const app = await appWith(`cv-remove-${language}`, language, turnsIn(language), appearance);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 800 });
        await importCvs(page);
        await page.goto("applycalm://app/index.html#workspace");
        await toFitCard(page, say, PAGES);
        const job = await page.evaluate(() => location.hash);

        // Keep changes nothing.
        const dialog = await askRemoval(page, say, SUPPORT);
        await page.screenshot({ path: join(shots, `dialog-${language}-${appearance}.png`) });
        await dialog.getByRole("button", { name: say("remove.cancel") }).click();
        assert.deepEqual((await cvNames(page)).toSorted(), ["Maps", "Support"]);

        await removeCv(page, say, SUPPORT);
        assert.deepEqual(await cvNames(page), ["Maps"]);
        await go(page, job);
        await applyWithMaps(page, say, `fit-${language}-${appearance}.png`);

        const folder = applicationFolder(app.userData);
        const sent = readFileSync(join(folder, "resume.pdf"));
        await removeCv(page, say, MAPS);
        assert.deepEqual(await cvNames(page), []);
        await shown(page.getByText(say("cvs.none"), { exact: true }), { timeout: STEP_MS });
        await go(page, job);
        const record = await openRecord(page, say);
        // Among the facts at its head, and beside its file.
        const named = record.locator("[data-cv-version]").filter({ hasText: MAPS.name });
        await shown(named.last());
        assert.equal(await named.count(), 2);
        await page.screenshot({ path: join(shots, `record-${language}-${appearance}.png`) });
        assert.deepEqual(readFileSync(join(folder, "resume.pdf")), sent);
        assertInOrder(await readBack(folder, language), [
          "Rana Example",
          LUMEN[language].title,
          LINE[language],
        ]);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a fit card with no CV left sends the person to add one", LIMIT, async () => {
  const app = await appWith("cv-remove-none", "en", turnsIn("en"));
  const say = messagesOf("en");
  try {
    const { page } = app;
    await setPageSize(page, { width: 1280, height: 800 });
    await importCvs(page);
    await page.goto("applycalm://app/index.html#workspace");
    await toFitCard(page, say, PAGES);
    const job = await page.evaluate(() => location.hash);
    await removeCv(page, say, MAPS);
    await removeCv(page, say, SUPPORT);
    await go(page, job);
    const card = fitCard(page, say);
    const none = say("fit.noneLeft", { cv: isolated(SUPPORT.name) });
    await shown(card.getByText(none, { exact: true }), { timeout: STEP_MS });
    assert.equal(await card.getByRole("button", { name: say("fit.tailor") }).isDisabled(), true);
    await page.screenshot({ path: join(shots, "none-en-light.png") });
    await card.getByRole("button", { name: say("cvs.add") }).click();
    await shownAt(page, (address) => address.hash === "#cv/import", { timeout: STEP_MS });
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
