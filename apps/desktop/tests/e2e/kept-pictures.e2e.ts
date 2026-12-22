// What the macOS job shows for a failed test: a picture of the app as the test left it.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { freshFolder, LIMIT, startApp, watchFront } from "./app.ts";
import { keepPictures } from "./kept-pictures.ts";

const neverInFront = watchFront();
const PNG = Buffer.from("89504e470d0a1a0a", "hex");

void test("the app's page is kept as a picture, and a closed app gives none", LIMIT, async () => {
  const folder = freshFolder("kept-pictures");
  const app = await startApp(folder, { language: "ar", appearance: "dark" });
  const browser = app.page.context().browser() ?? undefined;
  try {
    await keepPictures(browser, join(folder, "open"));
    const picture = readFileSync(join(folder, "open-closed-1.png"));
    assert.deepEqual(picture.subarray(0, PNG.length), PNG);
  } finally {
    await app.close();
  }
  await keepPictures(browser, join(folder, "gone"));
  assert.equal(existsSync(join(folder, "gone-closed-1.png")), false);
});

void test("the app never came to the front while the tests ran", neverInFront);
