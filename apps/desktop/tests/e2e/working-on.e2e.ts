// How the open row of Working on is drawn, beyond what the measured pass looks at.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFolder, LIMIT, openScreen, setPageSize, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();
const USUAL = { width: 1280, height: 800 } as const;

void test("no hairline runs above or under the open row of Working on", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-open-row"), {
    language: "en",
    appearance: "light",
  });
  try {
    await setPageSize(app.page, USUAL);
    // Tallbird is the third row, so it has a row above it and rows below.
    await openScreen(app.page, "workspace/tallbird");
    const rows = app.page.locator(`[data-part=sidebar] nav[aria-labelledby] li`);
    const lines = await rows.evaluateAll((items) =>
      items.map((item) => getComputedStyle(item).borderBottomColor),
    );
    const none = "rgba(0, 0, 0, 0)";
    assert.deepEqual(
      lines.slice(0, 4).map((line) => line === none),
      [false, true, true, false],
    );
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
