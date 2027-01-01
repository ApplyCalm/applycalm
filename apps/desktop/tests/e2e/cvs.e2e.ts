// How the CVs preview and the fit card's choice of CV behave, beyond what the measured pass
// looks at. The owner chose several CVs on 2026-12-01 (PRD, Journey A and B).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { CVS } from "../../src/renderer/preview/data/cvs.ts";
import { freshFolder, LIMIT, openScreen, setPageSize, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();
const USUAL = { width: 1280, height: 800 } as const;
const arabic = CVS.find((cv) => cv.language === "ar");

async function openApp(
  name: string,
  language: "en" | "ar",
  screen: string,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const app = await startApp(freshFolder(name), { language, appearance: "light" });
  // A test closes the app it was given, so one that never reaches the test is closed here.
  try {
    await setPageSize(app.page, USUAL);
    await openScreen(app.page, screen);
  } catch (error) {
    await app.close();
    throw error;
  }
  return app;
}

void test("a CV's preview is set in the CV's own language and direction", LIMIT, async () => {
  assert.ok(arabic !== undefined, "no Arabic CV");
  const app = await openApp("cvs-sheet", "ar", "cv");
  try {
    for (const cv of CVS) {
      await openScreen(app.page, `cv/${cv.id}`);
      const sheet = app.page.locator("[data-sheet]");
      assert.equal(await sheet.getAttribute("lang"), cv.language, cv.id);
      assert.equal(await sheet.getAttribute("dir"), cv.language === "ar" ? "rtl" : "ltr", cv.id);
    }
  } finally {
    await app.close();
  }
});

void test(
  "the fit card proposes a CV and takes another choice, and an application with its CV chosen names it on the card and in the facts",
  LIMIT,
  async () => {
    const app = await openApp("cvs-fit", "en", "workspace/orchard");
    try {
      const choice = app.page.getByRole("radiogroup", { name: "CV for this job" });
      const options = choice.getByRole("radio");
      assert.equal(await options.count(), CVS.length);
      const proposed = choice.getByRole("radio", { checked: true });
      assert.match((await proposed.textContent()) ?? "", /^Payments.*Proposed/);
      assert.ok(
        (await app.page.getByRole("heading", { name: "Why Payments" }).count()) === 1,
        "no reasons for the proposed CV",
      );
      const other = options.filter({ hasText: /^Frontend/ });
      await other.click();
      assert.equal(await other.getAttribute("aria-checked"), "true");
      assert.equal(await proposed.count(), 1, "more than one CV chosen");

      // Another application, whose CV is chosen already: nothing is left to choose.
      await openScreen(app.page, "workspace/fernbrook");
      assert.equal(await app.page.getByRole("radiogroup").count(), 0);
      assert.equal(await app.page.locator("[data-part=feed] [data-cv]").textContent(), "Frontend");
      const fact = app.page.locator("dl > div").filter({ hasText: /^CV/ }).locator("dd");
      assert.equal(await fact.textContent(), `${isolated("Frontend")}, v1`);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in Arabic, a CV's version keeps the app's direction around an English name",
  LIMIT,
  async () => {
    const app = await openApp("cvs-version-ar", "ar", "applications/copperleaf");
    try {
      const versions = app.page.locator("[data-part=record] [data-cv-version]");
      const directions = await versions.evaluateAll((items) =>
        items.map((item) => getComputedStyle(item).direction),
      );
      assert.deepEqual(directions, ["rtl", "rtl"]);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
