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

// Made-up data only (AGENTS.md, rule 8). More than the list has room for at the height below.
const JOBS = Array.from({ length: 12 }, (_none, at) => `Garden Planner ${String(at + 1)}`);
const SIZE = { width: 1280, height: 700 };

async function seed(folder: string): Promise<void> {
  mkdirSync(join(folder, "workspace"));
  const jobs = JOBS.map((roleTitle) =>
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
/** The address of one row, by its place from the top or, below zero, from the foot. */
const row = async (page: Page, place: number) =>
  (await rows(page).nth(place).getAttribute("href")) ?? "";
/** Where the page itself says it is. Playwright hears of a move a moment later. */
const at = (page: Page) => page.evaluate(() => location.hash);

/** Changes the application of `href` with no press of the person's. */
const becomes = (page: Page, href: string, status: "ready" | "inProgress" | "applied") =>
  page.evaluate((move) => window.applycalm.moveApplication(move), {
    application: href.slice("#workspace/".length),
    status,
  });

/** The application at the foot of the list comes to its top. */
async function lastComesFirst(page: Page): Promise<string> {
  const href = await row(page, -1);
  await becomes(page, href, "ready");
  await until("the row at the top", async () => (await row(page, 0)) === href || undefined);
  return href;
}

/** The middle of a row, for a pointer that stays there while the rows move. */
async function middle(page: Page, place: number) {
  const box = await rows(page).nth(place).boundingBox();
  assert.ok(box);
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

/** Runs `check` on the applications beside their list, with a clock only the test moves. */
async function withRows(name: string, check: (page: Page) => Promise<void>) {
  const userData = freshFolder(`sidebar-shift-${name}`);
  await seed(userData);
  const app = await startApp(userData, { language: "en", appearance: "light" });
  const { page } = app;
  try {
    await setPageSize(page, SIZE);
    await goTo(page, "#applications");
    await shown(rows(page).nth(JOBS.length - 1), { state: "attached", timeout: STEP_MS });
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now + 1000);
    await check(page);
  } finally {
    await app.close();
  }
}

void test("a press on a row that just came under the pointer opens nothing", LIMIT, () =>
  withRows("top", async (page) => {
    const [x, y] = await middle(page, 0);
    const led = await lastComesFirst(page);
    await page.mouse.click(x, y);
    assert.equal(await at(page), "#applications");
    // Half a second later the person has seen the row that stands there.
    await page.clock.runFor(500);
    await page.mouse.click(x, y);
    assert.equal(await at(page), led);
    // The keys go to the row in hand wherever it moved, so they open it at once.
    await page.clock.runFor(500);
    await goTo(page, "#applications");
    const next = await lastComesFirst(page);
    await rows(page).first().press("Enter");
    assert.equal(await at(page), next);
  }),
);

void test("a list scrolled to its end that gets shorter moves its rows too", LIMIT, () =>
  withRows("end", async (page) => {
    await rows(page).last().scrollIntoViewIfNeeded();
    const [x, y] = await middle(page, JOBS.length - 1);
    const [last, before] = [await row(page, -1), await row(page, -2)];
    // The last one was sent, so the one over it slides down to the end of the list.
    await becomes(page, last, "applied");
    await until("the shorter list", async () => (await row(page, -1)) === before || undefined);
    await page.mouse.click(x, y);
    assert.equal(await at(page), "#applications");
    await page.clock.runFor(500);
    await page.mouse.click(x, y);
    assert.equal(await at(page), before);
  }),
);

void test("a scroll moves the rows for the person, who can press one at once", LIMIT, () =>
  withRows("scroll", async (page) => {
    const [x, y] = await middle(page, 0);
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 100);
    const list = working(page).locator(".working-list");
    // It glides, so the row under the pointer is known at its end alone.
    const ends = () =>
      list.evaluate((one) => one.scrollTop === Math.min(100, one.scrollHeight - one.clientHeight));
    await until("the end of the scroll", async () => (await ends()) || undefined);
    const under = await page.evaluate(
      ([left, top]) => document.elementFromPoint(left, top)?.closest("a")?.getAttribute("href"),
      [x, y] as const,
    );
    // Another application changes in its place, and its new sign says that the list was drawn again.
    await becomes(page, await row(page, 0), "ready");
    await shown(rows(page).first().locator("[data-next]"), { state: "attached" });
    await page.mouse.click(x, y);
    assert.equal(await at(page), under);
  }),
);

void test("a scroll of the whole sidebar moves the rows for the person too", LIMIT, () =>
  withRows("middle", async (page) => {
    // So low that the sidebar scrolls as one.
    await setPageSize(page, { width: SIZE.width, height: 450 });
    const whole = page.locator("[data-part=sidebar-middle]");
    await shown(whole.and(page.locator("[data-scrollable]")));
    const went = await whole.evaluate((part) => {
      part.scrollTop = part.scrollHeight;
      return part.scrollTop;
    });
    assert.ok(went > 40, `the sidebar went ${went} px`);
    const [aimed, under] = [await rows(page).nth(1).boundingBox(), await row(page, 1)];
    assert.ok(aimed);
    // Another application changes in its place, and its new sign says that the list was drawn again.
    await becomes(page, await row(page, 0), "ready");
    await shown(rows(page).first().locator("[data-next]"), { state: "attached" });
    await page.mouse.click(aimed.x + aimed.width / 2, aimed.y + 8);
    assert.equal(await at(page), under);
  }),
);

void test("no row of a hidden sidebar rests, as none moves there", LIMIT, () =>
  withRows("hidden", async (page) => {
    await setPageSize(page, { width: 900, height: SIZE.height });
    await shown(rows(page).first(), { state: "hidden" });
    const sign = rows(page).first().locator("[data-next]");
    await becomes(page, await row(page, 0), "ready");
    await shown(sign, { state: "attached" });
    // The rows went from their places as the sidebar hid. From here on they stand still.
    await page.clock.runFor(500);
    await becomes(page, await row(page, 0), "inProgress");
    await shown(sign, { state: "detached" });
    assert.equal(await page.locator("[data-moved]").count(), 0);
  }),
);

void test(
  "neither a press that opened nothing nor a lone Shift makes the next move the person's",
  LIMIT,
  () =>
    withRows("input", async (page) => {
      const [x, y] = await middle(page, 0);
      await lastComesFirst(page);
      // They let go of it over the page.
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(SIZE.width / 2, SIZE.height / 2);
      await page.mouse.up();
      await lastComesFirst(page);
      await page.mouse.click(x, y);
      assert.equal(await at(page), "#applications");
      await page.clock.runFor(1000);
      await page.keyboard.press("Shift");
      await lastComesFirst(page);
      await page.mouse.click(x, y);
      assert.equal(await at(page), "#applications");
    }),
);

after(() => {
  neverInFront();
});
