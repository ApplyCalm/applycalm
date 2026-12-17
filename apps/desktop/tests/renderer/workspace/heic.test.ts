import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { heicProfile } from "../../../src/renderer/workspace/heic.ts";

const blocks = readFileSync(join(import.meta.dirname, "../../fixtures/blocks.heic"));

void test("the decoder only sees complete metadata with bounded image dimensions", () => {
  assert.equal(heicProfile(blocks), "srgb");
  assert.equal(heicProfile(blocks.subarray(0, 120)), undefined);
  const large = Buffer.from(blocks);
  large.writeUInt32BE(64_000_001, large.indexOf("ispe") + 8);
  assert.equal(heicProfile(large), undefined);
  const empty = Buffer.from(blocks);
  empty.writeUInt32BE(0, empty.indexOf("ispe") + 12);
  assert.equal(heicProfile(empty), undefined);
  const broken = Buffer.from(blocks);
  broken.writeUInt32BE(3, broken.indexOf("iprp") - 4);
  assert.equal(heicProfile(broken), undefined);
});

void test("the colour property distinguishes Display P3 from sRGB", () => {
  const wide = Buffer.from(blocks);
  wide.writeUInt16BE(12, wide.indexOf("nclx") + 4);
  assert.equal(heicProfile(wide), "display-p3");
});
