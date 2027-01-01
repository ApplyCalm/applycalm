// What a run with APPLYCALM_E2E_PICTURES keeps for a failed test: a picture of the app as the test left it.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "node:process";
import { test } from "node:test";
import { freshFolder, LIMIT, startApp, watchFront } from "./app.ts";
import { keepPictures } from "./kept-pictures.ts";

const neverInFront = watchFront();
const PNG = Buffer.from("89504e470d0a1a0a", "hex");

/** Runs `body` as a run that asks for pictures, as the release check does. */
async function picturesAsked(body: () => Promise<void>): Promise<void> {
  const asked = env["APPLYCALM_E2E_PICTURES"];
  env["APPLYCALM_E2E_PICTURES"] = "1";
  try {
    await body();
  } finally {
    if (asked === undefined) delete env["APPLYCALM_E2E_PICTURES"];
    else env["APPLYCALM_E2E_PICTURES"] = asked;
  }
}

void test("the app's page is kept as a picture as it closes, and no later", LIMIT, async () => {
  const folder = freshFolder("kept-pictures");
  const app = await startApp(folder, { language: "ar", appearance: "dark" });
  const browser = app.page.context().browser() ?? undefined;
  await picturesAsked(app.close);
  const picture = readFileSync(`${folder}-closed-1.png`);
  assert.deepEqual(picture.subarray(0, PNG.length), PNG);
  await keepPictures(browser, join(folder, "gone"));
  assert.equal(existsSync(join(folder, "gone-closed-1.png")), false);
});

void test(
  "a picture that cannot be kept leaves the test's own failure, and the app closes",
  LIMIT,
  async () => {
    const folder = freshFolder("no-room");
    // A folder stands where each file would go, so neither the picture nor the reason can be written.
    for (const kind of ["png", "txt"]) mkdirSync(`${folder}-closed-1.${kind}`);
    const app = await startApp(folder, { language: "en", appearance: "light" });
    const failing = async () => {
      try {
        throw new Error("The test's own failure");
      } finally {
        await app.close();
      }
    };
    await picturesAsked(() => assert.rejects(failing, /The test's own failure/));
    assert.equal(app.page.context().browser()?.isConnected(), false);
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
