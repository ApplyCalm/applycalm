import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  IMPORT_TURN,
  importCvs,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { refusal } from "./picture-steps.ts";
import { interrupt, kept, missing, pdf, photo } from "./interrupted-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/composer-interrupted");
mkdirSync(shots, { recursive: true });
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];

async function replace(page: Page, say: Say) {
  const retry = page.getByRole("button", {
    name: say("composer.reattachNamed", { name: missing }),
  });
  await shown(retry);
  const input = page.locator("[data-part=reattach-input]");
  await input.setInputFiles({
    name: "other.bin",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("example"),
  });
  await refusal(page, say("composer.refused.kind", { name: "other.bin" }));
  await shown(retry);
  assert.ok(await page.getByRole("button", { name: say("composer.send") }).isDisabled());
  await input.setInputFiles(pdf);
  await shown(page.getByText("cv.pdf", { exact: true }), { timeout: STEP_MS });
  assert.equal(await page.getByText(missing, { exact: true }).count(), 0);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, removing the last missing file after a switch releases Send`,
    LIMIT,
    async () => {
      const app = await appWith(`missing-switch-${language}`, language, turns);
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        await interrupt(page, userData);
        await shown(page.getByText(kept, { exact: true }), { timeout: STEP_MS });
        const id = shownId(page);
        const remove = (name: string) =>
          page.getByRole("button", {
            name: say("composer.removePicture", { name }),
          });
        await remove(kept).click();
        await remove(photo).click();
        await page.evaluate(() => {
          location.hash = "#applications";
        });
        await shown(page.locator("main li").first());
        await page.evaluate((key) => {
          location.hash = `#workspace/${key}`;
        }, id);
        await shown(remove(missing));
        const field = page.locator("#composer");
        await field.fill("Review the application.");
        const submit = page.getByRole("button", { name: say("composer.send") });
        assert.ok(await submit.isDisabled());
        await remove(missing).press("Enter");
        assert.equal(await field.evaluate((input) => input === document.activeElement), true);
        assert.ok(await submit.isEnabled());
        assert.equal(await page.locator("#draft-files-note").count(), 0);
        await submit.click();
        await shown(
          page.locator("[data-part=feed]").getByText("Review the application.", { exact: true }),
        );
      } finally {
        await app.close();
      }
    },
  );

  for (const theme of ["light", "dark"] as const) {
    void test(
      `in ${language} and ${theme}, an interrupted file blocks Send until replaced or removed`,
      LIMIT,
      async () => {
        const label = `${language}-${theme}`;
        const app = await appWith(`interrupt-${label}`, language, turns, theme);
        const { page, userData } = app;
        const say = messagesOf(language);
        try {
          await setPageSize(page, { width: 960, height: 640 });
          await importCvs(page);
          await toFitCard(page, say, { link, form });
          const field = page.locator("#composer");
          const words = "Please compare these files.";
          await field.fill(words);
          await interrupt(page, userData);
          await shown(page.getByText(missing, { exact: true }), { timeout: STEP_MS });
          await shown(page.getByText(photo, { exact: true }));
          await shown(page.getByText(kept, { exact: true }));
          const submit = page.getByRole("button", { name: say("composer.send") });
          assert.ok(await submit.isDisabled());
          assert.equal(await submit.getAttribute("title"), say("composer.off.interrupted"));
          await field.press("Enter");
          assert.equal(await field.inputValue(), words);
          await attachmentShot(page, join(shots, `${label}.png`));
          const remove = page.getByRole("button", {
            name: say("composer.removePicture", { name: photo }),
          });
          await remove.click();
          assert.ok(await submit.isDisabled());
          await setPageSize(page, { width: 1280, height: 800 });
          await shown(page.getByText(missing, { exact: true }));
          await attachmentShot(page, join(shots, `${label}-wide.png`));
          await replace(page, say);
          assert.ok(await submit.isEnabled());
          await field.press("Enter");
          const feed = page.locator("[data-part=feed]");
          await shown(feed.getByText(kept, { exact: true }), { timeout: STEP_MS });
          await shown(feed.getByText("cv.pdf", { exact: true }));
          assert.equal(await feed.getByText(photo, { exact: true }).count(), 0);
        } finally {
          await app.close();
        }
      },
    );
  }
}

void test("the app never came to the front while the tests ran", neverInFront);
