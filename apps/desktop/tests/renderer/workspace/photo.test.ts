import assert from "node:assert/strict";
import { test } from "node:test";
import { preparePhoto } from "../../../src/renderer/workspace/photo.ts";
import { photoPixels } from "../../../src/renderer/workspace/photo-size.ts";

// Only headers are needed. No test should allocate the bitmap described here.
void test("an oversized JPEG or PNG is refused before a decoder starts", async () => {
  const png = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 117, 48, 0, 0, 117, 48,
  ]);
  const jpeg = new Uint8Array([
    255, 216, 255, 225, 0, 6, 1, 2, 3, 4, 255, 255, 194, 0, 11, 8, 31, 64, 31, 65, 1, 1, 17, 0,
  ]);
  for (const bytes of [png, jpeg]) {
    assert.deepEqual(await preparePhoto({ name: "photo" }, bytes), {
      reason: "pixels",
      picture: "photo",
    });
  }
});

void test("a JPEG frame at the limit fits, but a truncated segment has no readable size", () => {
  const bytes = new Uint8Array([0, 255, 216, 255, 192, 0, 11, 8, 31, 64, 31, 64, 1, 1, 17, 0]);
  assert.equal(photoPixels(bytes.subarray(1), "jpeg"), 64_000_000);
  assert.equal(photoPixels(bytes.subarray(1, 12), "jpeg"), 0);
  assert.equal(photoPixels(new Uint8Array([255, 216, 255, 225, 0, 0]), "jpeg"), 0);
  assert.equal(photoPixels(new Uint8Array(20), "png"), 0);
});
