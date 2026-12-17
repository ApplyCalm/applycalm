import assert from "node:assert/strict";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, shownWhen, watchFront } from "./app.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";
import { drawnPng, held, holds, pick, png, refusal } from "./picture-steps.ts";
import {
  field,
  sendButton,
  toFit,
  kept,
  TURNS,
  WORDS,
  PDF,
  tailorInReach,
} from "./composer-picture-steps.ts";
const neverInFront = watchFront();
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "composer-picture-drafts",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Playwright copies the files into memory over CDP. Chromium needs the paths so a move
// between the start of the drag and the drop causes a real read failure.
async function dropWithMovedFile(page: Page, folder: string, moved: string) {
  const bytes = new Uint8Array(await drawnPng(page, "Which map?"));
  const paths = ["first.png", moved, "last.png"].map((name) => join(folder, name));
  for (const path of paths) writeFileSync(path, bytes);
  const chooser = await page.evaluateHandle(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.id = "drag-source";
    input.multiple = true;
    input.hidden = true;
    document.body.append(input);
    return input;
  });
  const session = await page.context().newCDPSession(page);
  try {
    const { root } = await session.send("DOM.getDocument");
    const { nodeId } = await session.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "#drag-source",
    });
    await session.send("DOM.setFileInputFiles", { nodeId, files: paths });
  } finally {
    await session.detach();
  }
  const drag = await chooser.evaluateHandle((input) => {
    const data = new DataTransfer();
    for (const file of input.files ?? []) data.items.add(file);
    input.remove();
    return data;
  });
  renameSync(join(folder, moved), join(folder, "elsewhere.png"));
  await page.locator("#composer").dispatchEvent("drop", { dataTransfer: drag });
}

for (const language of ["en", "ar"] as const) {
  for (const appearance of ["light", "dark"] as const) {
    void test(
      `in ${language} and ${appearance}, one notice explains when unsent attachments disappear`,
      LIMIT,
      async () => {
        const app = await appWith(
          `draft-notice-${language}-${appearance}`,
          language,
          TURNS,
          appearance,
        );
        const say = messagesOf(language);
        try {
          const { page } = app;
          await toFit(page, say);
          const note = page.locator("#draft-files-note");
          const box = field(page, say);
          await box.fill(WORDS[language]);
          assert.equal(await note.count(), 0);
          const image = await drawnPng(page, "Example");
          await pick(page, [png("first.png", image), png("second.png", image)]);
          await holds(page, say, 2);
          assert.equal(await note.count(), 1);
          await shown(note);
          assert.equal(await note.textContent(), say("composer.draftFiles"));
          assert.match((await box.getAttribute("aria-describedby")) ?? "", /\bdraft-files-note\b/u);
          await shown(page.getByText(say("composer.toProviderWithPictures"), { exact: true }));
          for (const size of [
            { width: 1280, height: 800 },
            { width: 960, height: 640 },
          ]) {
            await setPageSize(page, size);
            await shown(note);
            await attachmentShot(
              page,
              join(shots, `${language}-draft-${appearance}-${size.width}.png`),
            );
          }
          for (const name of ["first.png", "second.png"]) {
            await page
              .getByRole("button", { name: say("composer.removePicture", { name }) })
              .click();
            assert.equal(await note.count(), name === "first.png" ? 1 : 0);
          }
          assert.equal(await box.getAttribute("aria-describedby"), "composer-note");
          assert.equal(await box.inputValue(), WORDS[language]);
        } finally {
          await app.close();
        }
      },
    );
  }

  void test(
    `in ${language}, a long file warning leaves the fit action within reach at the smallest size`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-name-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        await field(page, say).fill(Array.from({ length: 20 }, () => WORDS[language]).join("\n"));
        const moved = `${"W".repeat(250)}.png`;
        const image = await drawnPng(page, "Which map?");
        await pick(page, [
          png("first.png", image),
          { ...PDF, name: moved },
          png("last.png", image),
        ]);
        await holds(page, say, 2);
        await refusal(page, say("composer.refused.kind", { name: moved }));
        await page.screenshot({ path: join(shots, `${language}-long.png`) });
        await setPageSize(page, { width: 960, height: 640 });
        await tailorInReach(page, say);
        await field(page, say).press("Shift+Tab");
        const warning = page.locator("[data-part=attach-refused]");
        assert.ok(await warning.evaluate((note) => document.activeElement === note));
        await page.keyboard.press("End");
        await shownWhen(page, () => {
          const note = document.querySelector("[data-part=attach-refused]");
          return (
            note &&
            note.scrollTop > 0 &&
            note.scrollTop + note.clientHeight >= note.scrollHeight - 1
          );
        });
        await tailorInReach(page, say);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a moved file is named and the pictures around it still send`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-moved-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        await field(page, say).fill(WORDS[language]);
        const moved = language === "en" ? "صورة.png" : `portfolio-${"a".repeat(60)}.png`;
        await dropWithMovedFile(page, freshFolder(`moved-files-${language}`), moved);
        await holds(page, say, 2);
        await shown(page.getByText(say("composer.off.interrupted"), { exact: true }));
        assert.ok(await sendButton(page, say).isDisabled());
        const remove = page.getByRole("button", {
          name: say("composer.removePicture", { name: moved }),
        });
        await shown(remove);
        const names = ["first.png", "last.png"];
        assert.deepEqual(await held(page, say), names);
        assert.equal(await field(page, say).inputValue(), WORDS[language]);
        await page.screenshot({ path: join(shots, `${language}-moved.png`) });
        await remove.click();
        await sendButton(page, say).click();
        await shown(page.locator("[data-part=feed]").getByText(WORDS[language], { exact: true }));
        assert.deepEqual(await kept(page), [[WORDS[language], names]]);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, preview the chosen draft picture without sending it`,
    LIMIT,
    async () => {
      const app = await appWith(`preview-picture-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        const name = "form.png";
        const first = await drawnPng(page, "First question");
        const second = await drawnPng(page, "Second question");
        await pick(page, [png(name, first), png(name, second)]);
        await holds(page, say, 2);
        await field(page, say).fill(WORDS[language]);
        const preview = page.getByRole("button", {
          name: say("composer.previewPicture", { name }),
        });
        assert.equal(await preview.count(), 2);
        const opener = preview.last();
        const src = await opener.locator("img").getAttribute("src");
        assert.notEqual(src, await preview.first().locator("img").getAttribute("src"));
        await opener.press("Enter");
        const dialog = page.getByRole("dialog", { name: say("composer.previewTitle") });
        const full = dialog.getByRole("img", { name });
        await shown(full);
        assert.equal(await full.getAttribute("src"), src);
        assert.ok(await full.evaluate((image) => image.clientWidth > 400));
        assert.equal(await page.locator("[data-part=page]").count(), 0);
        await page.screenshot({ path: join(shots, `${language}-preview.png`) });
        await page.keyboard.press("Escape");
        await shown(dialog, { state: "detached" });
        assert.ok(await opener.evaluate((button) => button === document.activeElement));
        await preview.first().click();
        await shown(full);
        assert.notEqual(await full.getAttribute("src"), src);
        await dialog.getByRole("button", { name: say("composer.closePreview") }).click();
        await shown(dialog, { state: "detached" });
        assert.deepEqual(await held(page, say), [name, name]);
        assert.equal(await field(page, say).inputValue(), WORDS[language]);
        assert.deepEqual(await kept(page), []);
      } finally {
        await app.close();
      }
    },
  );
}
void test("the app never came to the front while the tests ran", neverInFront);
