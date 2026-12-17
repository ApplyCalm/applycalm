// How Working on draws its open row and the edges of a list with more rows out of view.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { drawn } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";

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

const shots = join(import.meta.dirname, "../../dist/e2e/working-on");
mkdirSync(shots, { recursive: true });

// Read the two fades Chromium paints, including the shorter one near an end.
async function fades(list: Locator) {
  await drawn(list.page());
  await shown(list);
  return list.evaluate((element) => {
    const style = getComputedStyle(element);
    if (style.maskImage === "none") return [0, 0];
    if (!style.maskComposite.startsWith("intersect")) throw new Error("The fades cover each other");
    return [...style.maskImage.matchAll(/([\d.]+)px/g)].map((match) => Number(match[1]));
  });
}

async function checkList(page: Page, working: Locator, name: string, newJob: string) {
  const list = working.getByRole("list");
  await shown(list);
  const room = await list.evaluate((element) => element.scrollHeight - element.clientHeight);
  assert.ok(room > 24, "the fixture needs rows beyond both edges when scrolled halfway");
  assert.deepEqual(await fades(list), [0, 12]);
  await list.evaluate((element) => element.scrollTo(0, 4));
  assert.deepEqual(await fades(list), [4, 12]);
  await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  assert.deepEqual(await fades(list), [12, 0]);
  await list.evaluate((element, top) => element.scrollTo(0, top), Math.floor(room / 2));
  assert.deepEqual(await fades(list), [12, 12]);
  await page.screenshot({ path: join(shots, `${name}.png`) });
  await working.getByRole("button", { name: newJob, exact: true }).press("Tab");
  assert.ok(
    await list
      .getByRole("link")
      .first()
      .evaluate((row) => row.matches(":focus-visible")),
  );
  assert.deepEqual(await fades(list), [0, 0]);
  await page.keyboard.press("Shift+Tab");
  await list.evaluate((element) => element.scrollTo(0, 0));
  assert.deepEqual(await fades(list), [0, 12]);
  await setPageSize(page, USUAL);
  assert.deepEqual(await fades(list), [0, 0]);
}

// Six preview jobs fit at the smallest height. Eight live jobs overflow there and fit at 800.
async function fillSidebar(folder: string) {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const jobs = Array.from({ length: 8 }, (_, index) =>
    addApplication({
      company: "Orchard Lane",
      roleTitle: `Garden Planner ${index}`,
      location: null,
      sourceUrl: `http://127.0.0.1:1/garden/${index}`,
      status: "in_progress",
    }),
  );
  await Effect.runPromise(Effect.provide(Effect.all(jobs), storageLayer(workspace)));
}

for (const language of ["en", "ar"] as const) {
  for (const appearance of ["light", "dark"] as const) {
    const name = `${language}-${appearance}`;
    void test(`Working on fades only where more rows wait in ${name}`, LIMIT, async () => {
      const folder = freshFolder(`working-on-${name}`);
      await fillSidebar(folder);
      const app = await startApp(folder, { language, appearance });
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 640 });
        const say = messagesOf(language);
        const working = page.getByRole("navigation", { name: say("frame.workingOn") });
        await shown(working.getByRole("link").nth(7));
        await checkList(page, working, name, say("start.newApplication"));
        await setPageSize(page, { width: 960, height: 640 });
        await page.getByRole("button", { name: say("frame.showSidebar") }).click();
        await shown(page.locator("[data-overlay]"));
        assert.deepEqual(await fades(working.getByRole("list")), [0, 12]);
      } finally {
        await app.close();
      }
    });
  }
}

void test("the app never came to the front while the tests ran", neverInFront);
