import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { count, megabytes } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { drop, feedPictures, held, holds, paste, pick, png, refusal } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/composer-photos");
mkdirSync(shots, { recursive: true });
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];
// Two rectangles, red and blue, drawn for this test and encoded with sips.
const blocks = [...readFileSync(join(import.meta.dirname, "../fixtures/blocks.heic"))];

async function checkBlocks(page: Page, name: string) {
  const image = page.getByRole("img", { name, exact: true });
  await shown(image, { timeout: STEP_MS });
  const result = await image.evaluate(async (element) => {
    if (!(element instanceof HTMLImageElement)) throw new Error("Expected a photo");
    await element.decode();
    const canvas = new OffscreenCanvas(64, 32);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("No canvas");
    context.drawImage(element, 0, 0);
    const first = context.getImageData(8, 16, 1, 1).data;
    const last = context.getImageData(56, 16, 1, 1).data;
    return {
      jpeg: element.src.startsWith("data:image/jpeg;base64,"),
      size: [element.naturalWidth, element.naturalHeight],
      red: Number(first[0]) > Number(first[2]) + 80,
      blue: Number(last[2]) > Number(last[0]) + 80,
    };
  });
  assert.deepEqual(result, { jpeg: true, size: [64, 32], red: true, blue: true });
}

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, a photo over the source limit names both sizes`, LIMIT, async () => {
    const app = await appWith(`photos-limit-${language}`, language, turns);
    try {
      const { page } = app;
      const say = messagesOf(language);
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      await page.locator("[data-part=attach-input]").evaluate((input, header) => {
        if (!(input instanceof HTMLInputElement)) throw new Error("Missing file input");
        const data = new DataTransfer();
        data.items.add(
          new File([new Uint8Array(header), new Uint8Array(50 * 1024 * 1024)], "large.heic", {
            type: "image/heic",
          }),
        );
        input.files = data.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, blocks);
      const note = page.locator("[data-part=attach-refused]");
      await shown(note.filter({ hasText: "large.heic" }));
      const text = await note.innerText();
      assert.ok(text.includes(megabytes(50, language)), text);
      assert.ok(text.includes(megabytes(10, language)), text);
      await page.screenshot({ path: join(shots, `${language}-limit.png`) });
      const wide = Buffer.from(blocks);
      const offset = wide.indexOf("ispe") + 8;
      wide.writeUInt32BE(8001, offset);
      wide.writeUInt32BE(8000, offset + 4);
      await pick(page, [{ name: "wide.heif", type: "image/heif", bytes: [...wide] }]);
      await shown(note.filter({ hasText: "wide.heif" }));
      await refusal(
        page,
        say("composer.refused.pixels", { name: "wide.heif", max: count(64, language) }),
      );
      await page.screenshot({ path: join(shots, `${language}-pixels.png`) });
      await pick(page, [{ name: "small.heic", type: "image/heic", bytes: blocks }]);
      await checkBlocks(page, "small.jpg");
    } finally {
      await app.close();
    }
  });
  void test(`in ${language}, a bad HEIC leaves room for the converted photos`, LIMIT, async () => {
    const app = await appWith(`photos-${language}`, language, turns);
    try {
      const { page } = app;
      const say = messagesOf(language);
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const violations: string[] = [];
      page.on("console", (message) => {
        if (message.text().includes("Content Security Policy")) violations.push(message.text());
      });
      await pick(page, [
        { name: "broken.heic", type: "image/heic", bytes: blocks.slice(0, 120) },
        { name: "blocks.HEIC", type: "image/heic", bytes: blocks },
      ]);
      await refusal(page, say("composer.refused.kind", { name: "broken.heic" }));
      assert.deepEqual(violations, []);
      assert.deepEqual(await held(page, say), ["blocks.jpg"]);
      await checkBlocks(page, "blocks.jpg");
      const accepts = await page.locator("[data-part=attach-input]").getAttribute("accept");
      assert.ok(accepts?.includes(".heic") && accepts.includes(".heif"));
      await page.screenshot({ path: join(shots, `${language}-refused.png`) });
      await drop(page, { name: "ألوان.HeIf", type: "", bytes: blocks });
      await holds(page, say, 2);
      await checkBlocks(page, "ألوان.jpg");
      assert.equal(await paste(page, { name: "clip", type: "image/heif", bytes: blocks }), true);
      await holds(page, say, 3);
      await checkBlocks(page, "clip.jpg");
      const names = ["blocks.jpg", "ألوان.jpg", "clip.jpg"];
      assert.deepEqual(await held(page, say), names);
      await page.screenshot({ path: join(shots, `${language}-draft.png`) });
      await send(page, say, language === "en" ? "Check these colours." : "تحقق من هذه الألوان.");
      await shown(page.locator("[data-part=pictures] img").nth(2), { timeout: STEP_MS });
      assert.deepEqual(await feedPictures(page), [names.map((name) => ({ name, drawn: true }))]);
      await page.screenshot({ path: join(shots, `${language}-sent.png`) });
    } finally {
      await app.close();
    }
  });
}

async function picture({ width, height, type }: { width: number; height: number; type: string }) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("No canvas");
  context.fillRect(0, 0, width, height);
  const blob = await canvas.convertToBlob({ type });
  return [...new Uint8Array(await blob.arrayBuffer())];
}

void test(
  "large pictures shrink to a 2000 pixel edge and keep their proportions",
  LIMIT,
  async () => {
    const app = await appWith("photos-size", "en", turns);
    try {
      const { page } = app;
      const say = messagesOf("en");
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const wide = await page.evaluate(picture, { width: 2400, height: 600, type: "image/png" });
      const tall = await page.evaluate(picture, { width: 1200, height: 2400, type: "image/jpeg" });
      await pick(page, [
        png("wide.png", wide),
        { name: "tall.jpg", type: "image/jpeg", bytes: tall },
      ]);
      await holds(page, say, 2);
      const images = page.getByRole("list", { name: say("composer.pictures") }).locator("img");
      assert.deepEqual(
        await images.evaluateAll((items) =>
          items.map((item) => {
            if (!(item instanceof HTMLImageElement)) throw new Error("Expected a picture");
            return [item.naturalWidth, item.naturalHeight, item.src.split(";")[0]];
          }),
        ),
        [
          [2000, 500, "data:image/png"],
          [1000, 2000, "data:image/jpeg"],
        ],
      );
      // A JPEG with padding after its end marker exceeds the limit until re-encoded.
      const padded = Buffer.concat([Buffer.from(tall), Buffer.alloc(10 * 1024 * 1024)]);
      await page.locator("[data-part=attach-input]").setInputFiles({
        name: "padded.jpg",
        mimeType: "image/jpeg",
        buffer: padded,
      });
      await holds(page, say, 3);
      assert.deepEqual(await held(page, say), ["wide.png", "tall.jpg", "padded.jpg"]);
    } finally {
      await app.close();
    }
  },
);

void test("an animated PNG keeps both frames even when wider than 2000 pixels", LIMIT, async () => {
  const app = await appWith("photos-animated", "en", turns);
  try {
    const { page } = app;
    const say = messagesOf("en");
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const frames = readFileSync(join(import.meta.dirname, "../fixtures/two-frames.png"));
    await pick(page, [png("frames.png", [...frames])]);
    await holds(page, say, 1);
    const image = page.getByRole("img", { name: "frames.png", exact: true });
    assert.equal(
      await image.getAttribute("src"),
      `data:image/png;base64,${frames.toString("base64")}`,
    );
  } finally {
    await app.close();
  }
});

void test(
  "photo formats follow the bytes even when the names and file types disagree",
  LIMIT,
  async () => {
    const app = await appWith("photos-brands", "en", turns);
    try {
      const { page } = app;
      const say = messagesOf("en");
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const avif = readFileSync(join(import.meta.dirname, "../fixtures/blocks.avif"));
      await pick(page, [
        { name: "wrong.heic", type: "image/heic", bytes: [...avif] },
        { name: "camera.jpg", type: "image/jpeg", bytes: blocks },
        { name: "sequence.heif", type: "image/heif-sequence", bytes: blocks },
        { name: "still.heic", type: "image/x-heic", bytes: blocks },
        { name: "last.heic", type: "image/heic", bytes: blocks },
      ]);
      await checkBlocks(page, "last.jpg");
      assert.deepEqual(await held(page, say), [
        "camera.jpg",
        "sequence.jpg",
        "still.jpg",
        "last.jpg",
      ]);
      await refusal(page, say("composer.refused.kind", { name: "wrong.heic" }));
      await drop(page, { name: "unlabelled", type: "", bytes: blocks });
      await checkBlocks(page, "unlabelled.jpg");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
