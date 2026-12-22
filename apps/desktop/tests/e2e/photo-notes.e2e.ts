// A photo that holds a place and a device is attached and sent through the real app (Next 150). The
// file the agent is given holds neither, and the photo stands the way up the camera held it.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts photo-notes
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import {
  ascii,
  chunk,
  DEVICE,
  exifSegment,
  notes,
  number32,
  part,
  PLACE,
} from "../../../../packages/core/tests/noted-picture.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { holds, pick } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];
// The camera was held on its side, so the picture turns a quarter to stand.
const SIDEWAYS = notes(6);
const WIDTH = 64;
const HEIGHT = 32;

/** A picture the page draws, red then blue, WIDTH by HEIGHT (AGENTS.md, rule 8). */
const drawn = async (page: Page, type: string) => {
  const bytes = await page.evaluate(
    async ({ kind, width, height }) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("No canvas");
      context.fillStyle = "red";
      context.fillRect(0, 0, width / 2, height);
      context.fillStyle = "blue";
      context.fillRect(width / 2, 0, width / 2, height);
      const blob = await canvas.convertToBlob({ type: kind });
      return [...new Uint8Array(await blob.arrayBuffer())];
    },
    { kind: type, width: WIDTH, height: HEIGHT },
  );
  return Buffer.from(bytes);
};

const notedJpeg = (bytes: Buffer) =>
  Buffer.concat([bytes.subarray(0, 2), exifSegment(SIDEWAYS), bytes.subarray(2), ascii(PLACE)]);
// The header chunk of a PNG ends at byte 33.
const notedPng = (bytes: Buffer) =>
  Buffer.concat([
    bytes.subarray(0, 33),
    chunk("eXIf", SIDEWAYS),
    chunk("tEXt", ascii(`Comment\0${PLACE}`)),
    bytes.subarray(33),
  ]);
// The browser's WebP starts with a VP8X part, whose flags at byte 20 say which notes follow.
const notedWebp = (bytes: Buffer) => {
  assert.equal(bytes.toString("latin1", 12, 16), "VP8X");
  const parts = Buffer.concat([bytes.subarray(8), part("EXIF", SIDEWAYS)]);
  parts[12] = Number(parts[12]) | 0x08;
  return Buffer.concat([ascii("RIFF"), number32(parts.length, true), parts]);
};

/** How the page draws each picture of `scope`: its size, and the colour at its top. */
const looks = (page: Page, scope: string) =>
  page.locator(`${scope} img`).evaluateAll((images) =>
    Promise.all(
      images.map(async (image) => {
        if (!(image instanceof HTMLImageElement)) throw new Error("Expected a picture");
        await image.decode();
        const context = new OffscreenCanvas(32, 32).getContext("2d");
        if (context === null) throw new Error("No canvas");
        context.drawImage(image, 0, 0, 32, 32);
        const [red, , blue] = context.getImageData(28, 3, 1, 1).data;
        const top = Number(red) > Number(blue) ? "red" : "blue";
        return { name: image.alt, size: [image.naturalWidth, image.naturalHeight], top };
      }),
    ),
  );

void test("a photo sent to the agent leaves its place and device behind", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await appWith("photo-notes", "en", turns);
  const { page, userData } = app;
  try {
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const photos = [
      { name: "badge.jpg", type: "image/jpeg", bytes: notedJpeg(await drawn(page, "image/jpeg")) },
      { name: "badge.png", type: "image/png", bytes: notedPng(await drawn(page, "image/png")) },
      { name: "badge.webp", type: "image/webp", bytes: notedWebp(await drawn(page, "image/webp")) },
    ];
    await pick(
      page,
      photos.map(({ bytes, ...photo }) => ({ ...photo, bytes: [...bytes] })),
    );
    await holds(page, say, photos.length);
    const before = await looks(page, `ul[aria-label="${say("composer.pictures")}"]`);
    // The page itself turns the photo by the camera's note, so there is something to lose.
    assert.deepEqual(before[0], { name: "badge.jpg", size: [HEIGHT, WIDTH], top: "red" });
    await send(page, say, "This is my badge.");
    await shown(page.locator("[data-part=pictures] img").nth(photos.length - 1), {
      timeout: STEP_MS,
    });
    assert.deepEqual(await looks(page, "[data-part=pictures]"), before);
    const kept = join(userData, "workspace", "attachments", shownId(page));
    const files = readdirSync(kept);
    assert.equal(files.length, photos.length);
    for (const file of files) {
      const bytes = readFileSync(join(kept, file));
      assert.ok(!bytes.includes(PLACE) && !bytes.includes(DEVICE), file);
    }
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
