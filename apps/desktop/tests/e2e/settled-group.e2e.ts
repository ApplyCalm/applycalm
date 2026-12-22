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
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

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

/** Three applications at work, of which the last had no activity for ten days. */
async function seed(folder: string) {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  await Effect.runPromise(
    Effect.provide(
      Effect.gen(function* () {
        const quiet = yield* add("Seed Librarian", "Orchard Lane");
        const sql = yield* SqlClient.SqlClient;
        const then = new Date(Date.now() - 10 * DAY).toISOString();
        yield* sql`UPDATE applications SET updated_at = ${then} WHERE id = ${quiet}`;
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

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`applications settle and come back in ${language}`, LIMIT, async () => {
    const folder = freshFolder(`settled-group-${language}`);
    await seed(folder);
    const settings = { language, appearance } as const;
    const say = messagesOf(language);
    let app = await startApp(folder, settings);
    try {
      await setPageSize(app.page, { width: 1280, height: 800 });
      await settles(app.page, say);
      await app.page.screenshot({ path: join(shots, `${language}.png`) });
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

void test("the app never came to the front while the tests ran", neverInFront);
