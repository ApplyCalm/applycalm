// A press on a row of Working on that something else moved a moment before, as an agent that asks
// brings its own row to the top. It opens nothing, or the person would be in an application they
// did not choose. T3 Code's sidebar drops such a press too (`Sidebar.shiftGuard.ts`).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts sidebar-shift
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { goTo, working } from "./sign-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();

// Made-up data only (AGENTS.md, rule 8).
const ROLES = ["Garden Planner", "Map Designer", "Bird Keeper"];

async function seed(folder: string): Promise<void> {
  mkdirSync(join(folder, "workspace"));
  const jobs = ROLES.map((roleTitle) =>
    addApplication({
      company: "Orchard Lane",
      roleTitle,
      location: null,
      sourceUrl: null,
      status: "in_progress",
    }),
  );
  const saved = Effect.provide(Effect.all(jobs), storageLayer(join(folder, "workspace")));
  await Effect.runPromise(saved);
}

const rows = (page: Page) => working(page).locator('a[href*="#workspace/"]');
const first = (page: Page) => rows(page).first().getAttribute("href");
/** Where the page itself says it is. Playwright hears of a move a moment later. */
const at = (page: Page) => page.evaluate(() => location.hash);

/** Changes the application at the foot of the list, with no press, and waits until it leads. */
async function lastComesFirst(page: Page): Promise<string> {
  const href = (await rows(page).last().getAttribute("href")) ?? "";
  const application = href.slice("#workspace/".length);
  await page.evaluate(
    (id) => window.applycalm.moveApplication({ application: id, status: "ready" }),
    application,
  );
  await until("the row at the top", async () => ((await first(page)) === href ? true : undefined));
  return href;
}

void test("a press on a row that just came under the pointer opens nothing", LIMIT, async () => {
  const userData = freshFolder("sidebar-shift");
  await seed(userData);
  const app = await startApp(userData, { language: "en", appearance: "light" });
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await goTo(page, "#applications");
    await shown(rows(page).nth(ROLES.length - 1), { timeout: STEP_MS });
    const place = await rows(page).first().boundingBox();
    assert.ok(place);
    const press = () => page.mouse.click(place.x + place.width / 2, place.y + place.height / 2);
    // The clock stands still, and moves only as this test says.
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now + 1000);
    const led = await lastComesFirst(page);
    await press();
    assert.equal(await at(page), "#applications");
    // Half a second later the person has seen the row that stands there.
    await page.clock.runFor(500);
    await press();
    assert.equal(await at(page), led);
    // The keys go to the row in hand wherever it moved, so they open it at once.
    await page.clock.runFor(500);
    await goTo(page, "#applications");
    const next = await lastComesFirst(page);
    await rows(page).first().press("Enter");
    assert.equal(await at(page), next);
  } finally {
    await app.close();
  }
});

after(() => {
  neverInFront();
});
