import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { heicProfile } from "../../../src/renderer/workspace/heic.ts";
import { preparePhoto } from "../../../src/renderer/workspace/photo.ts";

const blocks = readFileSync(join(import.meta.dirname, "../../fixtures/blocks.heic"));

void test("the decoder only sees complete metadata with bounded image dimensions", () => {
  assert.equal(heicProfile(blocks), "srgb");
  assert.equal(heicProfile(blocks.subarray(0, 120)), undefined);
  const large = Buffer.from(blocks);
  large.writeUInt32BE(64_000_001, large.indexOf("ispe") + 8);
  assert.equal(heicProfile(large), "pixels");
  const empty = Buffer.from(blocks);
  empty.writeUInt32BE(0, empty.indexOf("ispe") + 12);
  assert.equal(heicProfile(empty), undefined);
  const broken = Buffer.from(blocks);
  broken.writeUInt32BE(3, broken.indexOf("iprp") - 4);
  assert.equal(heicProfile(broken), undefined);
});

void test("HEIF reports the same pixel limit as JPEG while a missing dimension is malformed", async () => {
  const bytes = Buffer.from(blocks);
  const offset = bytes.indexOf("ispe") + 8;
  bytes.writeUInt32BE(8001, offset);
  bytes.writeUInt32BE(8000, offset + 4);
  const file = { name: "wide.heif" };
  assert.deepEqual(await preparePhoto(file, bytes), { reason: "pixels", picture: file.name });
  bytes.writeUInt32BE(0, offset);
  assert.equal(await preparePhoto(file, bytes), undefined);
});

void test("AVIF and unrelated containers cannot pass as HEIF", () => {
  assert.equal(
    heicProfile(readFileSync(join(import.meta.dirname, "../../fixtures/blocks.avif"))),
    undefined,
  );
  const container = Buffer.from(blocks);
  container.write("free", 4);
  assert.equal(heicProfile(container), undefined);
  const compatible = Buffer.from(blocks);
  compatible.write("mif1", 8);
  assert.equal(heicProfile(compatible), "srgb");
  compatible.write("avis", 16);
  assert.equal(heicProfile(compatible), undefined);
});

void test("the colour property distinguishes Display P3 from sRGB", () => {
  const wide = Buffer.from(blocks);
  wide.writeUInt16BE(12, wide.indexOf("nclx") + 4);
  assert.equal(heicProfile(wide), "display-p3");
});

void test("only the primary image determines the decoded colours", () => {
  // An extra P3 property belongs to item 2. The fixture's primary item is 1.
  const start = blocks.indexOf("colr") - 4;
  const extra = Buffer.from(blocks.subarray(start, start + blocks.readUInt32BE(start)));
  extra.writeUInt16BE(12, extra.indexOf("nclx") + 4);
  const at = blocks.indexOf("ipma") - 4;
  const end = at + blocks.readUInt32BE(at);
  const entry = Buffer.from([0, 2, 1, 7]);
  const both = Buffer.concat([
    blocks.subarray(0, at),
    extra,
    blocks.subarray(at, end),
    entry,
    blocks.subarray(end),
  ]);
  for (const [name, added] of [
    ["meta", 23],
    ["iprp", 23],
    ["ipco", 19],
    ["ipma", 4],
  ] as const) {
    const size = both.indexOf(name) - 4;
    both.writeUInt32BE(both.readUInt32BE(size) + added, size);
  }
  both.writeUInt32BE(2, both.indexOf("ipma") + 8);
  assert.equal(heicProfile(both), "srgb");
  both.writeUInt16BE(2, both.indexOf("pitm") + 8);
  assert.equal(heicProfile(both), "display-p3");
});
