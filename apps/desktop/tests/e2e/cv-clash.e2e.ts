// A CV's form that was open while another device changed the CV, such as the person's phone: nothing
// is saved over the change, what they typed stays, and they take the newer CV or save over it
// (ARCHITECTURE §8). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot, importCvs, importTurn } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/cv-clash");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const SUMMARY = {
  en: "Answers the couriers who read the maps.",
  ar: "تجيب السعاة الذين يقرؤون الخرائط.",
};
const supportOf = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.listCvs()).find((cv) => cv.id === "2"));

/** Another device, such as the person's phone, gives Support a title while its form is open. */
const changesElsewhere = (page: Page, title: string) =>
  page.evaluate(async (next) => {
    const form = await window.applycalm.cvToEdit("2");
    if (form === null) throw new Error("Support is there");
    const { printable: _printable, choices: _choices, ...input } = form;
    await window.applycalm.saveCv({ ...input, title: next });
  }, title);

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a CV that changed elsewhere is not saved over until the person says so`,
    LIMIT,
    async () => {
      const appearance = language === "en" ? "light" : "dark";
      const turns = [importTurn(language)];
      const app = await appWith(`cv-clash-${language}`, language, turns, appearance);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        const save = page.getByRole("button", { name: say("cvs.save") });
        await page.goto("applycalm://app/index.html#cv/2/edit");
        await shown(save, { timeout: STEP_MS });
        const [title, summary] = [
          page.getByLabel(say("cvs.title"), { exact: true }),
          page.getByLabel(say("cvs.summary"), { exact: true }),
        ];
        const clash = page.locator("[data-part=cv-clash]");
        await summary.fill(SUMMARY[language]);
        await changesElsewhere(page, "Support lead");
        await save.click();
        await shown(clash.getByText("Support lead", { exact: true }), { timeout: STEP_MS });
        assert.equal((await supportOf(page))?.printable.summary, "");
        assert.equal(await summary.inputValue(), SUMMARY[language]);
        await clash.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `clash-${language}.png`));
        // A press on the usual Save still saves nothing over the newer one.
        await save.click();
        await shown(clash, { timeout: STEP_MS });
        assert.equal((await supportOf(page))?.title, "Support lead");

        await clash.getByRole("button", { name: say("cvs.clash.take") }).click();
        await shownWhen(
          page,
          () => document.querySelector("[data-part=cv-clash]") === null,
          undefined,
          { timeout: STEP_MS },
        );
        assert.deepEqual(
          [await title.inputValue(), await summary.inputValue()],
          ["Support lead", ""],
        );
        await summary.fill(SUMMARY[language]);
        await changesElsewhere(page, "Support manager");
        await save.click();
        await shown(clash.getByText("Support manager", { exact: true }), { timeout: STEP_MS });
        await clash.getByRole("button", { name: say("cvs.clash.over") }).click();
        await shown(page.locator("[data-part=record]"), { timeout: STEP_MS });
        const saved = await supportOf(page);
        assert.deepEqual(
          [saved?.title, saved?.printable.summary],
          ["Support lead", SUMMARY[language]],
        );
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
