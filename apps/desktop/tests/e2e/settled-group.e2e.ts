// Settling an application from the sidebar and its record, and Settled under Working on
// (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { Locator, Page } from "playwright-core";
import { outsideAgent } from "../outside-agent.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import { button, choice, connected, goTo } from "./outside-steps.ts";

const neverInFront = watchFront();
const DAY = 24 * 60 * 60 * 1000;
const shots = join(import.meta.dirname, "../../dist/e2e/settled-group");
mkdirSync(shots, { recursive: true });

const add = (roleTitle: string, company: string) =>
  addApplication({
    company,
    roleTitle,
    location: null,
    sourceUrl: `http://127.0.0.1:1/${encodeURIComponent(roleTitle)}`,
    status: "in_progress",
  });

/** Two applications at work after `quiet` ones that had no activity for ten days. */
async function seed(folder: string, quiet: readonly string[] = ["Seed Librarian"]) {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  await Effect.runPromise(
    Effect.provide(
      Effect.gen(function* () {
        for (const role of quiet) yield* add(role, "Orchard Lane");
        const sql = yield* SqlClient.SqlClient;
        const then = new Date(Date.now() - 10 * DAY).toISOString();
        yield* sql`UPDATE applications SET updated_at = ${then}`;
        yield* add("Map Editor", "Kestrel Maps");
        yield* add("Garden Planner", "Orchard Lane");
      }),
      storageLayer(workspace),
    ),
  );
}

const sidebar = (page: Page) => page.locator("[data-part=sidebar]");
const working = (page: Page) => sidebar(page).locator("nav[aria-labelledby] li");
const settled = (page: Page) => sidebar(page).locator("[data-part=settled]");
const inSettled = (page: Page, name: RegExp) => settled(page).getByRole("link", { name });

async function choose(page: Page, row: ReturnType<typeof inSettled>, label: string) {
  await row.click({ button: "right" });
  await page.getByRole("dialog").getByRole("option", { name: label, exact: true }).click();
}

async function settles(page: Page, say: Say) {
  // The quiet one settled as the app started, and its group is folded.
  const fold = settled(page).getByRole("button", { name: new RegExp(say("frame.settled")) });
  await shown(fold);
  assert.equal(await fold.getAttribute("aria-expanded"), "false");
  assert.equal(await working(page).count(), 2);
  await fold.click();
  await shown(inSettled(page, /Seed Librarian/u));
  await choose(
    page,
    working(page).getByRole("link", { name: /Garden Planner/u }),
    say("record.settle"),
  );
  await shown(inSettled(page, /Garden Planner/u));
  assert.equal(await working(page).count(), 1);
}

async function comesBack(page: Page, say: Say) {
  await inSettled(page, /Seed Librarian/u).press("Shift+F10");
  await shown(page.getByRole("option", { name: say("record.unsettle"), exact: true }));
  assert.equal(
    await page.getByRole("option", { name: say("record.snooze"), exact: true }).count(),
    0,
  );
  await page.getByRole("option", { name: say("commands.record"), exact: true }).click();
  const record = page.locator("[data-part=record]");
  await shown(page.getByRole("heading", { name: new RegExp(say("applications.settled")) }));
  await record.getByRole("button", { name: say("record.unsettle"), exact: true }).click();
  await shown(working(page).getByRole("link", { name: /Seed Librarian/u }));
  await shown(record.getByRole("button", { name: say("record.settle"), exact: true }));
}

void test(`applications settle and come back in ar`, LIMIT, async () => {
  const folder = freshFolder(`settled-group-ar`);
  await seed(folder);
  const settings = { language: "ar", appearance: "dark" } as const;
  const say = messagesOf("ar");
  let app = await startApp(folder, settings);
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    await settles(app.page, say);
    await app.page.screenshot({ path: join(shots, `ar.png`) });
    await comesBack(app.page, say);
    await app.close();
    // The next start keeps the group open and settles nothing the person brought back.
    app = await startApp(folder, settings);
    await shown(inSettled(app.page, /Garden Planner/u));
    await shown(working(app.page).getByRole("link", { name: /Seed Librarian/u }));
  } finally {
    await app.close();
  }
});

/** How far `part` ends past the window's end. */
const pastEnd = (part: Locator) =>
  part.evaluate((node) => node.getBoundingClientRect().bottom - innerHeight);

/** In `side` the person's menu is in the window, and each list shows a row and can be scrolled. */
async function keepsFoot(side: Locator) {
  const you = side.locator("[data-part=person]");
  await shown(you);
  assert.ok((await pastEnd(you)) < 0, `the menu ends ${await pastEnd(you)} px past the window`);
  const last = side.locator("[data-part=settled] li").last();
  await last.scrollIntoViewIfNeeded();
  const rows = await side.locator("[data-part=settled] ul").boundingBox();
  assert.ok(rows && rows.height >= 48, "Settled shows a whole row");
  const [row, foot] = [await last.boundingBox(), await you.boundingBox()];
  assert.ok(row && foot && row.y + row.height <= foot.y, "the last row ends over the menu");
  const atWork = await side.locator("nav[aria-labelledby]").boundingBox();
  assert.ok(atWork && atWork.height >= 104, "Working on keeps its heading and more than a row");
}

/** A job an agent outside the app suggests, which takes room in the sidebar too. */
async function suggests(page: Page, say: Say, folder: string) {
  await openSettings(page, "outside");
  await choice(page, say, "on").click();
  const agent = await outsideAgent(await connected(page, say, folder));
  await goTo(page, "#applications");
  const link = "https://harbor-grid.example/jobs/7";
  void Promise.allSettled([agent.propose({ company: "Harbor Grid", role: "Designer", link })]);
  await shown(sidebar(page).locator("[data-part=outside-job]"));
}

void test(
  "a long Settled list that is open leaves the person's menu in the window",
  LIMIT,
  async () => {
    const folder = freshFolder("settled-long");
    await seed(
      folder,
      Array.from({ length: 16 }, (_, nth) => `Archivist ${nth + 1}`),
    );
    const say = messagesOf("en");
    const app = await startApp(folder, { language: "en", appearance: "light" });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await settled(page)
        .getByRole("button", { name: new RegExp(say("frame.settled")) })
        .click();
      await shown(settled(page).getByRole("link").first());
      await page.screenshot({ path: join(shots, "long.png") });
      await keepsFoot(sidebar(page));
      await setPageSize(page, { width: 960, height: 640 });
      await page.getByRole("button", { name: say("frame.showSidebar") }).click();
      const over = page.locator("[data-overlay] [data-part=sidebar]");
      await shown(over);
      await page.screenshot({ path: join(shots, "long-small.png") });
      await keepsFoot(over);
      // With a suggested job too there is no room for all, so what is over the menu scrolls as one.
      await page.keyboard.press("Escape");
      await setPageSize(page, { width: 1280, height: 800 });
      await suggests(page, say, folder);
      await setPageSize(page, { width: 960, height: 640 });
      await button(page, say("frame.signs.show", { waits: say("notice.outsideJob") })).click();
      await shown(over.locator("[data-part=sidebar-middle][data-scrollable]"));
      await page.screenshot({ path: join(shots, "long-suggested.png") });
      await keepsFoot(over);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
