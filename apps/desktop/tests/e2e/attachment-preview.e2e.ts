// Opening what the person attached: a sent picture in its preview, and the pages of a PDF in the
// draft (docs/t3/timeline.md, docs/t3/composer.md).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { sendButton, toFit, TURNS, WORDS } from "./composer-picture-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";
import type { Say } from "./messages.ts";
import { drawnPng, holds, pick, png } from "./picture-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/attachment-preview");
mkdirSync(shots, { recursive: true });
const fixtures = join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures");
const PDF = {
  name: "Portfolio (Sample).pdf",
  type: "application/pdf",
  bytes: [...readFileSync(join(fixtures, "cv.pdf"))],
};
const NAMES = ["first.png", "second.png", "third.png"];

const previewOf = (from: Page | Locator, say: Say, name: string) =>
  from.getByRole("button", { name: say("composer.previewPicture", { name }) });

/** Sends one message with a picture for each of `names`, and gives the feed that shows them. */
async function sendPictures(page: Page, say: Say, names: readonly string[], words: string) {
  const drawn = await Promise.all(names.map((name) => drawnPng(page, name)));
  await pick(
    page,
    names.map((name, at) => png(name, drawn[at] ?? [])),
  );
  await holds(page, say, names.length);
  await page.locator("#composer").fill(words);
  await sendButton(page, say).click();
  const feed = page.locator("[data-part=feed]");
  await shown(previewOf(feed, say, names[0] ?? "").last(), { timeout: STEP_MS });
  return feed;
}

/** Waits until the preview draws picture `name`, the one at `at` of all three. */
async function drawsPicture(dialog: Locator, name: string, at: string) {
  const picture = dialog.getByRole("img", { name });
  await shown(picture, { timeout: STEP_MS });
  assert.ok(await picture.evaluate((image) => image.clientWidth > 300));
  await shown(dialog.getByText(at, { exact: true }));
  await shown(dialog.getByRole("heading", { name, exact: true }));
}

const LOOKS = [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const;

for (const [language, appearance] of LOOKS) {
  void test(
    `in ${language} and ${appearance}, a sent picture opens in a preview that goes through its message`,
    LIMIT,
    async () => {
      const label = `${language}-${appearance}`;
      const app = await appWith(`sent-preview-${label}`, language, TURNS, appearance);
      const say = messagesOf(language);
      const at = (number: string) => say("composer.pictureAt", { at: number, of: "3" });
      try {
        const { page } = app;
        await toFit(page, say);
        const feed = await sendPictures(page, say, NAMES, WORDS[language]);
        const opener = previewOf(feed, say, "second.png");
        await shown(opener);
        await attachmentShot(page, join(shots, `${label}-feed.png`));
        await opener.click();
        const dialog = page.getByRole("dialog");
        await drawsPicture(dialog, "second.png", at("2"));
        assert.equal(await page.locator("[data-part=page]").count(), 0, "the page covers it");
        await attachmentShot(page, join(shots, `${label}-picture.png`));
        await dialog.getByRole("button", { name: say("composer.nextPicture") }).click();
        await drawsPicture(dialog, "third.png", at("3"));
        await page.keyboard.press(language === "ar" ? "ArrowLeft" : "ArrowRight");
        await drawsPicture(dialog, "first.png", at("1"));
        await page.keyboard.press(language === "ar" ? "ArrowRight" : "ArrowLeft");
        await drawsPicture(dialog, "third.png", at("3"));
        await setPageSize(page, { width: 960, height: 640 });
        await drawsPicture(dialog, "third.png", at("3"));
        await attachmentShot(page, join(shots, `${label}-picture-small.png`));
        await page.keyboard.press("Escape");
        await shown(dialog, { state: "detached" });
        assert.ok(await opener.evaluate((button) => button === document.activeElement));
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language} and ${appearance}, a PDF in the draft shows its pages before it is sent`,
    LIMIT,
    async () => {
      const label = `${language}-${appearance}`;
      const app = await appWith(`draft-pdf-${label}`, language, TURNS, appearance);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        await pick(page, [PDF]);
        const opener = previewOf(page, say, PDF.name);
        await shown(opener, { timeout: STEP_MS });
        await attachmentShot(page, join(shots, `${label}-draft.png`));
        await opener.press("Enter");
        const dialog = page.getByRole("dialog", { name: PDF.name });
        await shown(dialog.locator("[data-pdf][data-state=open]"), { timeout: STEP_MS });
        const words = dialog.locator("[data-pdf-text][data-drawn]").first();
        await shown(words, { timeout: STEP_MS });
        assert.match((await words.textContent()) ?? "", /Rana Example/u);
        // One worker reads the file and one paints it, and both end with the preview.
        assert.equal(page.workers().length, 2);
        await attachmentShot(page, join(shots, `${label}-pdf.png`));
        await dialog.getByRole("button", { name: say("pdf.close") }).click();
        await shown(dialog, { state: "detached" });
        // PDF.js gets a moment to take its fonts out before both workers end.
        await Promise.all(
          page.workers().map((worker) => worker.waitForEvent("close", { timeout: STEP_MS })),
        );
        assert.equal(page.workers().length, 0);
        assert.ok(await opener.evaluate((button) => button === document.activeElement));
        // The preview takes a copy, so the bytes still go with the message.
        await page.locator("#composer").fill(WORDS[language]);
        await sendButton(page, say).click();
        const feed = page.locator("[data-part=feed]");
        await shown(
          feed.getByRole("button", { name: say("feed.previewDocument", { name: PDF.name }) }),
          {
            timeout: STEP_MS,
          },
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test("a picture sent alone opens with no way to another", LIMIT, async () => {
  const app = await appWith("sent-preview-one", "en", TURNS);
  const say = messagesOf("en");
  try {
    const { page } = app;
    await toFit(page, say);
    const feed = await sendPictures(page, say, ["alone.png"], WORDS.en);
    await previewOf(feed, say, "alone.png").press("Enter");
    const dialog = page.getByRole("dialog", { name: "alone.png" });
    await shown(dialog.getByRole("img", { name: "alone.png" }), { timeout: STEP_MS });
    assert.equal(await dialog.getByRole("button").count(), 1);
    await page.keyboard.press("ArrowRight");
    await shown(dialog.getByRole("img", { name: "alone.png" }));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
