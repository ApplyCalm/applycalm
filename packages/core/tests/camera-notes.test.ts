// What a camera wrote in a picture is gone before the picture is kept or told, and the picture
// itself is as it was (Next 150). Every picture and place here is made up (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { keepPictures, toldAfterSite } from "../src/attachments.ts";
import { withoutCameraNotes } from "../src/camera-notes.ts";
import { approved, atTime, inStore, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";
import {
  ascii,
  chunk,
  DEVICE,
  exifSegment,
  notes,
  number32,
  part,
  PLACE,
  segment,
} from "./noted-picture.ts";

const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);
const JFIF = segment(0xe0, ascii("JFIF\0\x01\x01\0\0\x01\0\x01\0\0"));
const COLOURS = segment(0xe2, ascii("ICC_PROFILE\0\x01\x01made-up profile"));
const ADOBE = segment(0xee, ascii("Adobe\0\x64\0\0\0\0\x01"));
const FRAME = segment(0xc2, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0]));
const TABLE = segment(0xc4, Buffer.from([0, 1, 2, 3]));
// A stuffed 0xFF, a restart marker and a fill byte, as coded data may hold.
const scan = (last: number) =>
  Buffer.concat([
    segment(0xda, Buffer.from([1, 1, 0, 0, 0, 0])),
    Buffer.from([7, 0xff, 0, 0xff, 0xd0, 9, last]),
  ]);
const jpegWith = (...extra: Uint8Array[]) =>
  Buffer.concat([SOI, JFIF, ...extra, COLOURS, ADOBE, FRAME, TABLE, scan(1), TABLE, scan(2), EOI]);

const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const pngWith = (...extra: Uint8Array[]) =>
  Buffer.concat([
    PNG_HEAD,
    chunk("IHDR", Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0])),
    chunk("gAMA", number32(45_455, false)),
    ...extra,
    chunk("IDAT", Buffer.from([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])),
    chunk("IEND", Buffer.alloc(0)),
  ]);

const webpWith = (flags: number, ...extra: Uint8Array[]) => {
  const parts = Buffer.concat([
    ascii("WEBP"),
    part("VP8X", Buffer.from([flags, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
    part("ICCP", ascii("odd")),
    part("VP8L", Buffer.from([0x2f, 0, 0, 0, 0])),
    ...extra,
  ]);
  return Buffer.concat([ascii("RIFF"), number32(parts.length, true), parts]);
};

const XMP = ascii(`http://ns.adobe.com/xap/1.0/\0<x>${PLACE}</x>`);
const without = (bytes: Uint8Array, kind: "jpeg" | "png" | "webp" | "gif") =>
  Buffer.from(withoutCameraNotes(bytes, kind));
/** Only the way up, as the cleaner writes it. */
const only = (orientation: number) =>
  Buffer.from([
    0x4d,
    0x4d,
    0,
    0x2a,
    0,
    0,
    0,
    8,
    0,
    1,
    1,
    0x12,
    0,
    3,
    0,
    0,
    0,
    1,
    0,
    orientation,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);

void test("the camera model points to a terminated ASCII value", () => {
  for (const orientation of [undefined, 1]) {
    const data = notes(orientation);
    const offset = data.readUInt32LE(18);
    const length = data.readUInt32LE(14);
    assert.deepEqual(data.subarray(offset, offset + length), ascii(`${DEVICE}\0`));
  }
});

void test("a JPEG loses the place, the device and what follows its end, and keeps its own data", () => {
  const second = Buffer.concat([SOI, exifSegment(notes(1)), EOI, ascii(`film ${PLACE}`)]);
  const noted = Buffer.concat([
    jpegWith(
      exifSegment(notes(1)),
      segment(0xe1, XMP),
      segment(0xe2, ascii(`MPF\0${PLACE}`)),
      segment(0xed, ascii(`Photoshop 3.0\0${PLACE}`)),
      segment(0xe5, ascii(DEVICE)),
      segment(0xfe, ascii(PLACE)),
    ),
    second,
  ]);
  assert.deepEqual(without(noted, "jpeg"), jpegWith());
  assert.deepEqual(without(jpegWith(), "jpeg"), jpegWith());
});

void test("a PNG loses its notes, its texts and its time", () => {
  const noted = Buffer.concat([
    pngWith(
      chunk("eXIf", notes(1)),
      chunk("tEXt", ascii(`Comment\0${PLACE}`)),
      chunk("iTXt", XMP),
      chunk("zTXt", ascii(DEVICE)),
      chunk("tIME", Buffer.alloc(7)),
      chunk("caBX", ascii(DEVICE)),
    ),
    ascii(PLACE),
  ]);
  assert.deepEqual(without(noted, "png"), pngWith());
});

void test("a WebP loses its notes, and its header stops naming them", () => {
  const noted = Buffer.concat([
    webpWith(0x2c, part("EXIF", notes(1)), part("XMP ", XMP), part("NOTE", ascii(PLACE))),
    ascii(PLACE),
  ]);
  assert.deepEqual(without(noted, "webp"), webpWith(0x20));
});

void test("a picture taken on its side stays the right way up in every kind", () => {
  for (const little of [true, false]) {
    for (const orientation of [2, 3, 6, 8]) {
      const exif = notes(orientation, little);
      const up = only(orientation);
      assert.deepEqual(without(jpegWith(exifSegment(exif)), "jpeg"), jpegWith(exifSegment(up)));
      assert.deepEqual(without(pngWith(chunk("eXIf", exif)), "png"), pngWith(chunk("eXIf", up)));
      const prefixed = Buffer.concat([ascii("Exif\0\0"), exif]);
      assert.deepEqual(
        without(webpWith(0x08, part("EXIF", prefixed)), "webp"),
        webpWith(0x08, part("EXIF", up)),
      );
    }
  }
});

void test("a picture is never longer than it was, however short its notes were", () => {
  // The way up alone, with no word on notes that follow, as the shortest notes a camera writes.
  for (const tail of [0, 1, 4]) {
    const exif = Buffer.concat([only(6).subarray(0, 22), Buffer.alloc(tail)]);
    const kept = only(6).subarray(0, tail === 4 ? 26 : 22);
    for (const [noted, kind, clean] of [
      [jpegWith(exifSegment(exif)), "jpeg", jpegWith(exifSegment(kept))],
      [pngWith(chunk("eXIf", exif)), "png", pngWith(chunk("eXIf", kept))],
      [webpWith(0x08, part("EXIF", exif)), "webp", webpWith(0x08, part("EXIF", kept))],
    ] as const) {
      const cleaned = without(noted, kind);
      assert.ok(cleaned.length <= noted.length, `${kind} grew with ${String(tail)} bytes more`);
      assert.deepEqual(cleaned, clean);
    }
  }
  // Notes that start inside their own first words are no camera's.
  const inside = Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 4, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6]);
  assert.deepEqual(without(jpegWith(exifSegment(inside)), "jpeg"), jpegWith());
});

void test("notes that make no sense go whole", () => {
  const broken = [
    notes(undefined),
    notes(77),
    notes(6).subarray(0, 9),
    ascii(`XX${PLACE}`),
    Buffer.alloc(0),
  ];
  for (const exif of broken) {
    assert.deepEqual(without(jpegWith(exifSegment(exif)), "jpeg"), jpegWith());
    assert.deepEqual(without(pngWith(chunk("eXIf", exif)), "png"), pngWith());
    assert.deepEqual(without(webpWith(0x08, part("EXIF", exif)), "webp"), webpWith(0));
  }
});

void test("a picture cut short keeps what it has, less its notes", () => {
  const jpeg = jpegWith();
  const cut = jpeg.subarray(0, jpeg.length - 6);
  assert.deepEqual(without(cut, "jpeg"), cut);
  const inNotes = Buffer.concat([SOI, JFIF, exifSegment(notes(6)).subarray(0, -4)]);
  assert.deepEqual(without(inNotes, "jpeg"), Buffer.concat([SOI, JFIF]));
  const png = pngWith().subarray(0, -14);
  assert.deepEqual(without(png, "png"), png);
});

void test("the few bytes left of a part cut off in its first words stay", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  assert.deepEqual(withoutCameraNotes(png, "png"), png);
  const webp = Uint8Array.from([...ascii("RIFF"), 7, 0, 0, 0, ...ascii("WEBP"), 1, 2, 3]);
  assert.deepEqual(withoutCameraNotes(webp, "webp"), webp);
});

void test("what is kept of a picture, and what a turn is told of one kept before, holds no place", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const noted = jpegWith(exifSegment(notes(6)), segment(0xe1, XMP));
    const sent = [{ name: "badge.jpg", bytes: noted }];
    await atTime(folder, NOW, keepPictures(folder, application, "My badge.", sent));
    const dir = join(folder, "attachments", String(application));
    const [name] = readdirSync(dir);
    assert.ok(name !== undefined);
    const clean = jpegWith(exifSegment(only(6)));
    assert.deepEqual(readFileSync(join(dir, name)), clean);
    writeFileSync(join(dir, name), noted);
    const { pictures } = await inStore(folder, toldAfterSite(folder, application));
    const [told] = pictures;
    assert.ok(told !== undefined);
    assert.deepEqual(Buffer.from(told.bytes), clean);
  }));
