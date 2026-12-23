// The picture of a CV's printed page, which the CVs page shows as its sheet (ARCHITECTURE §7,
// step 4). The main process draws it from the print template, in the real app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { freshFolder, LIMIT, type RunningApp, startApp, watchFront } from "./app.ts";
import type { SheetScale } from "../../src/shared/cv-sheet.ts";
import { PRINT_CVS } from "./print-cvs.ts";

const neverInFront = watchFront();

const PNG = "data:image/png;base64,";
// An A4 page is 210 mm by 297 mm, which is 794 by 1123 CSS pixels.
const A4 = { width: 794, height: 1123 };
// The picture is drawn at twice the page's pixels, so its text stays sharp on a dense screen.
const SCALE = 2;
// The print margin at the page's sides is 18 mm, 68 CSS pixels. A few pixels short of it is clear.
const SIDE = 64 * SCALE;

interface Picture {
  readonly width: number;
  readonly height: number;
  /** How opaque the pixel is, from 0 for the clear ground to 255. */
  readonly alpha: (x: number, y: number) => number;
}

/** The byte a PNG row's filter predicts from the pixels to its left, above and above-left. */
function predicted(filter: number, left: number, up: number, upLeft: number): number {
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return Math.floor((left + up) / 2);
  if (filter !== 4) return 0;
  const guess = left + up - upLeft;
  const [a, b, c] = [left, up, upLeft].map((byte) => Math.abs(guess - byte));
  if (a !== undefined && b !== undefined && c !== undefined && a <= b && a <= c) return left;
  return b !== undefined && c !== undefined && b <= c ? up : upLeft;
}

/** The RGBA bytes of a picture of 8-bit RGBA rows, each row's filter undone. */
function rowsOf(packed: Buffer, width: number, height: number): Uint8Array {
  const stride = width * 4;
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = packed[y * (stride + 1)] ?? 0;
    for (let i = 0; i < stride; i += 1) {
      const at = y * stride + i;
      const left = i >= 4 ? (pixels[at - 4] ?? 0) : 0;
      const up = y > 0 ? (pixels[at - stride] ?? 0) : 0;
      const upLeft = i >= 4 && y > 0 ? (pixels[at - stride - 4] ?? 0) : 0;
      const raw = packed[y * (stride + 1) + 1 + i] ?? 0;
      pixels[at] = (raw + predicted(filter, left, up, upLeft)) % 256;
    }
  }
  return pixels;
}

/** A PNG data address read into its pixels. Chromium writes 8-bit RGBA, which is all this reads. */
function pictureOf(address: string): Picture {
  assert.ok(address.startsWith(PNG), address.slice(0, 40));
  const png = Buffer.from(address.slice(PNG.length), "base64");
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  assert.deepEqual([png[24], png[25]], [8, 6], "8-bit RGBA");
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT")
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const pixels = rowsOf(inflateSync(Buffer.concat(data)), width, height);
  return { width, height, alpha: (x, y) => pixels[(y * width + x) * 4 + 3] ?? 0 };
}

/** Whether any pixel between these columns, on any row, has ink. */
function inkBetween(picture: Picture, from: number, to: number): boolean {
  for (let y = 0; y < picture.height; y += 1) {
    for (let x = from; x < to; x += 1) if (picture.alpha(x, y) > 0) return true;
  }
  return false;
}

const sheetOf = async (
  app: RunningApp,
  cv: PrintableCv,
  scale: SheetScale = SCALE,
): Promise<Picture> =>
  pictureOf(await app.page.evaluate((sent) => window.applycalm.cvSheet(sent), { cv, scale }));

void test(
  "a CV's sheet is a picture of its printed page, as wide as A4 and as long as the CV",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("cv-sheet"), { language: "en", appearance: "light" });
    try {
      const sheet = await sheetOf(app, PRINT_CVS.english);
      assert.equal(sheet.width, A4.width * SCALE);
      // The English CV runs onto a second page when printed, so its sheet is longer than one page.
      assert.ok(sheet.height > A4.height * SCALE, `${sheet.height} pixels high`);
      // The page's own ground is clear, so the sheet's paper colour shows behind the text.
      assert.equal(sheet.alpha(0, 0), 0);
    } finally {
      await app.close();
    }
  },
);

void test(
  "an Arabic CV's sheet keeps the print margins, its lines starting at the right one",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("cv-sheet-ar"), { language: "ar", appearance: "light" });
    try {
      const sheet = await sheetOf(app, PRINT_CVS.arabic);
      // A short CV still fills one page.
      assert.equal(sheet.height, A4.height * SCALE);
      assert.equal(inkBetween(sheet, 0, SIDE), false, "ink in the left margin");
      assert.equal(
        inkBetween(sheet, sheet.width - SIDE, sheet.width),
        false,
        "ink in the right margin",
      );
      assert.ok(
        inkBetween(sheet, sheet.width - SIDE - 40, sheet.width - SIDE),
        "no line at the right margin",
      );
    } finally {
      await app.close();
    }
  },
);

/** Whether any pixel on these rows has ink. */
function inkOnRows(picture: Picture, from: number, to: number): boolean {
  for (let y = from; y < to; y += 1) {
    for (let x = 0; x < picture.width; x += 1) if (picture.alpha(x, y) > 0) return true;
  }
  return false;
}

// Twelve times the English CV's jobs, so its picture is taller than the 16,384 pixels a GPU
// texture holds, where a picture could come back cut short or blank at its foot.
const LONG: PrintableCv = {
  ...PRINT_CVS.english,
  sections: PRINT_CVS.english.sections.map((section) => ({
    ...section,
    entries: Array.from({ length: 12 }, () => section.entries).flat(),
  })),
};

void test("a long CV's sheet holds all of it, down to its last line", LIMIT, async () => {
  const app = await startApp(freshFolder("cv-sheet-long"), { language: "en", appearance: "light" });
  try {
    const sheet = await sheetOf(app, LONG);
    assert.equal(sheet.width, A4.width * SCALE);
    assert.ok(sheet.height > 16_384, `${sheet.height} pixels high`);
    // The last line, the skills, sits just above the bottom margin of 16 mm, 60 CSS pixels.
    const bottom = sheet.height - 60 * SCALE;
    assert.ok(inkOnRows(sheet, bottom - 40 * SCALE, bottom), "no ink above the bottom margin");
  } finally {
    await app.close();
  }
});

/** How many lines cross the page from margin to margin, each at least `least` opaque throughout. */
function linesAcross(picture: Picture, margin: number, least: number): number {
  const columns = Array.from({ length: picture.width - 2 * margin }, (_, at) => margin + at);
  const rows = Array.from({ length: picture.height }, (_, y) =>
    columns.every((x) => picture.alpha(x, y) >= least),
  );
  return rows.filter((line, y) => line && rows[y - 1] !== true).length;
}

void test("a sheet keeps its thinnest lines at every scale it is drawn at", LIMIT, async () => {
  const app = await startApp(freshFolder("cv-sheet-scales"), {
    language: "en",
    appearance: "light",
  });
  try {
    const cv: PrintableCv = { ...PRINT_CVS.english, template: "compact" };
    const scales: readonly SheetScale[] = [2, 1, 0.5];
    for (const scale of scales) {
      const sheet = await sheetOf(app, cv, scale);
      assert.equal(sheet.width, A4.width * scale);
      // Compact's side margin is 14 mm, 53 CSS pixels. Every heading has a line under it.
      const lines = linesAcross(sheet, Math.ceil(54 * scale), 250);
      assert.equal(lines, cv.sections.length + 1, `lines at scale ${scale}`);
    }
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
