// Job searches, the named groups that hold applications as T3 Code's projects hold threads
// (T3_FEATURES §1). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/job-searches");
mkdirSync(shots, { recursive: true });

const add = (
  roleTitle: string,
  company: string,
  status: "in_progress" | "applied" = "in_progress",
) =>
  addApplication({
    company,
    roleTitle,
    location: null,
    sourceUrl: `http://127.0.0.1:1/${encodeURIComponent(roleTitle)}`,
    status,
  });

async function seed(folder: string) {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  await Effect.runPromise(
    Effect.provide(
      Effect.gen(function* () {
        yield* add("Seed Librarian", "Orchard Lane", "applied");
        const run = yield* startRun(yield* add("Route Planner", "Kestrel Maps"), "codex");
        yield* askQuestion(run, { question: "When could you start?" });
        yield* endRun(run, "ended");
        yield* add("Map Editor", "Kestrel Maps");
        yield* add("Garden Planner", "Orchard Lane");
      }),
      storageLayer(workspace),
    ),
  );
}

const NAMES = {
  en: { maps: "Maps, remote", gardens: "Gardens near Leeds", renamed: "Gardens and parks" },
  ar: { maps: "وظائف الخرائط عن بُعد", gardens: "حدائق قرب ليدز", renamed: "الحدائق والمتنزهات" },
} as const;
type Names = (typeof NAMES)["en" | "ar"];

const sidebar = (page: Page) => page.locator("[data-part=sidebar]");
const working = (page: Page) => sidebar(page).locator("nav[aria-labelledby]");
const folder = (page: Page, search: string) =>
  working(page)
    .locator("[data-part=folder]")
    .filter({
      has: page.locator("button[aria-expanded]").and(page.getByTitle(search, { exact: true })),
    });
const heading = (page: Page, search: string) =>
  folder(page, search).locator("button[aria-expanded]");
const job = (page: Page, search: string, role: RegExp) =>
  folder(page, search).getByRole("link", { name: role });
const headings = (page: Page) =>
  working(page)
    .locator("button[aria-expanded]")
    .evaluateAll((all) => all.map((each) => each.getAttribute("title")));

const option = (page: Page, label: string) =>
  page.getByRole("dialog").getByRole("option", { name: label, exact: true });

/** Writes the name in the open dialog, which has the keys, and saves it with Enter. */
async function writes(page: Page, say: Say, text: string) {
  const field = page.getByRole("dialog").getByRole("textbox", { name: say("searches.name") });
  await shown(field);
  assert.ok(await field.evaluate((element) => element === document.activeElement));
  await field.fill(text);
  await field.press("Enter");
  await shown(page.getByRole("dialog"), { state: "hidden" });
}

async function create(page: Page, say: Say, text: string) {
  await working(page)
    .getByRole("button", { name: say("searches.new"), exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const button = dialog.getByRole("button", { name: say("searches.create"), exact: true });
  await shown(button);
  assert.ok(await button.isDisabled());
  await writes(page, say, text);
  await shown(heading(page, text));
}

/** Two searches made with the person's own words, and every application still where it was. */
async function made(page: Page, say: Say, names: Names, language: string) {
  await shown(working(page).getByRole("link", { name: /Garden Planner/u }));
  assert.equal(await headings(page).then((all) => all.length), 0);
  await working(page)
    .getByRole("button", { name: say("searches.new"), exact: true })
    .click();
  await shown(page.getByRole("dialog"));
  await page.screenshot({ path: join(shots, `${language}-create.png`) });
  await page.keyboard.press("Escape");
  await shown(page.getByRole("dialog"), { state: "hidden" });
  await create(page, say, names.maps);
  await shown(job(page, say("searches.none"), /Garden Planner/u));
  await shown(folder(page, names.maps).getByText(say("frame.nothingInProgress")));
  await create(page, say, names.gardens);
  assert.deepEqual(await headings(page), [names.maps, names.gardens, say("searches.none")]);
}

async function moveTo(page: Page, row: ReturnType<typeof job>, say: Say, to: string) {
  await row.click({ button: "right" });
  await shown(option(page, say("commands.deleteAsk")));
  const menu = page.getByRole("dialog").getByRole("listbox");
  const scrolls = await menu.evaluate((one) => one.scrollHeight > one.clientHeight);
  assert.ok(!scrolls, "The row's menu hides some of its choices");
  await option(page, say("searches.move")).click();
  await option(page, to).click();
  await shown(page.getByRole("dialog"), { state: "hidden" });
}

/** Moves two applications from their rows' menu, by the pointer and by the keys. */
async function moved(page: Page, say: Say, names: Names, language: string) {
  const none = say("searches.none");
  await moveTo(page, job(page, none, /Garden Planner/u), say, names.gardens);
  await shown(job(page, names.gardens, /Garden Planner/u));
  await job(page, none, /Map Editor/u).press("Shift+F10");
  await option(page, say("searches.move")).click();
  await shown(option(page, names.gardens));
  await page.screenshot({ path: join(shots, `${language}-move.png`) });
  await page.keyboard.type(names.maps.slice(0, 4));
  await shown(option(page, names.gardens), { state: "hidden" });
  await page.keyboard.press("Enter");
  await shown(job(page, names.maps, /Map Editor/u));
  await moveTo(page, job(page, none, /Route Planner/u), say, names.maps);
  await shown(job(page, names.maps, /Route Planner/u));
  // Nothing is left out of a search, so the folder for that is gone.
  assert.deepEqual(await headings(page), [names.maps, names.gardens]);
}

const seen = (part: Locator) => part.evaluate((element) => getComputedStyle(element).opacity);

/** A folded search says how many it holds and that one needs the person, and stays folded. */
async function folds(page: Page, say: Say, names: Names, language: string) {
  await heading(page, names.maps).click();
  await shown(job(page, names.maps, /Map Editor/u), { state: "hidden" });
  await shown(
    working(page).getByRole("button", {
      name: new RegExp(`${names.maps}.*${say("status.needsYou")}.*(2|٢)`, "u"),
    }),
  );
  // The count gives way to the folder's buttons under the pointer alone, though a press leaves the
  // focus on the heading.
  const mark = heading(page, names.maps).locator("> span").last();
  assert.equal(await seen(mark), "0");
  await title(page).hover();
  assert.equal(await seen(mark), "1");
  await page.screenshot({ path: join(shots, `${language}-folded.png`) });
}

/** The open menu stands under its folder's heading or over it, whole and clear of it. */
async function besideHeading(page: Page, search: string) {
  const menu = page.getByRole("dialog");
  const [held, open] = await Promise.all([heading(page, search).boundingBox(), menu.boundingBox()]);
  assert.ok(held !== null && open !== null);
  const under = open.y - (held.y + held.height);
  const over = held.y - (open.y + open.height);
  const gap = Math.max(under, over);
  assert.ok(gap >= 0 && gap <= 8, `The folder's menu stands ${gap} px from its heading`);
  const list = menu.getByRole("listbox");
  assert.ok(await list.evaluate((one) => one.scrollHeight <= one.clientHeight));
}

async function renamed(page: Page, say: Say, names: Names, language: string) {
  await heading(page, names.gardens).click({ button: "right" });
  await shown(option(page, say("searches.moveUp")));
  await besideHeading(page, names.gardens);
  assert.equal(await option(page, say("searches.moveDown")).count(), 0);
  await page.screenshot({ path: join(shots, `${language}-menu.png`) });
  await option(page, say("searches.moveUp")).click();
  await shown(
    working(page).locator("[data-part=folder]").first().getByTitle(names.gardens, { exact: true }),
  );
  await heading(page, names.gardens).press("Shift+F10");
  await option(page, say("searches.rename")).click();
  await writes(page, say, names.renamed);
  await shown(heading(page, names.renamed));
  assert.deepEqual(await headings(page), [names.renamed, names.maps]);
}

/** The job search over a header's title, inside `part` of the page. */
const crumb = (page: Page, part: string, search: string) =>
  page.locator(`[data-part=${part}] [data-part=search-crumb]`).getByRole("link", { name: search });

const list = (page: Page) => page.locator("[data-part=list]");
const title = (page: Page) => page.getByRole("heading", { level: 1 });

/** The Applications page shows one search's applications, and a record there keeps it. */
async function filtered(page: Page, say: Say, names: Names, language: string) {
  await heading(page, names.maps).click({ button: "right" });
  await option(page, say("searches.show")).click();
  await shown(title(page).filter({ hasText: names.maps }));
  await shown(list(page).getByRole("link", { name: /Route Planner/u }));
  assert.equal(await list(page).getByRole("listitem").count(), 2);
  await page.screenshot({ path: join(shots, `${language}-filter.png`) });
  await list(page)
    .getByRole("combobox", { name: say("searches.label") })
    .click();
  await page.getByRole("option", { name: say("searches.all") }).click();
  await shown(title(page).filter({ hasText: say("frame.applications") }));
  // An application that was sent keeps its search too, from its record.
  await list(page)
    .getByRole("link", { name: /Seed Librarian/u })
    .click();
  const record = page.locator("[data-part=record]");
  await record.getByRole("combobox", { name: say("searches.move") }).click();
  await page.getByRole("option", { name: names.renamed }).click();
  await shown(crumb(page, "record", names.renamed));
  await list(page)
    .getByRole("combobox", { name: say("searches.label") })
    .click();
  await page.getByRole("option", { name: names.renamed }).click();
  await shown(title(page).filter({ hasText: names.renamed }));
  await list(page)
    .getByRole("link", { name: /Seed Librarian/u })
    .click();
  await shown(record.getByRole("heading", { name: /Seed Librarian/u }));
  await shown(title(page).filter({ hasText: names.renamed }));
  // The page's title names the search already.
  assert.equal(await crumb(page, "record", names.renamed).count(), 0);
  assert.equal(await list(page).getByRole("listitem").count(), 2);
  await page.screenshot({ path: join(shots, `${language}-record.png`) });
}

/** A new application started from a search's folder is in it. */
async function startsInside(page: Page, say: Say, names: Names, language: string) {
  await heading(page, names.renamed).hover();
  await folder(page, names.renamed)
    .getByRole("button", { name: say("searches.newIn", { name: names.renamed }), exact: true })
    .click();
  const box = page.locator("[data-part=agent]").getByRole("textbox");
  await shown(box);
  await shown(crumb(page, "agent", names.renamed));
  await box.fill("http://127.0.0.1:1/orchard-keeper");
  await box.press("Enter");
  // The agent has not read the job yet, so its row goes by the link.
  await shown(job(page, names.renamed, /orchard-keeper/u));
  await shown(folder(page, names.renamed).locator('[aria-current="page"]'));
  // The header of an open application names its search too, and the name opens the search.
  await job(page, names.renamed, /Garden Planner/u).click();
  await shown(title(page).filter({ hasText: "Garden Planner" }));
  await shown(crumb(page, "agent", names.renamed));
  await page.screenshot({ path: join(shots, `${language}-crumb.png`) });
  await crumb(page, "agent", names.renamed).click();
  await shown(title(page).filter({ hasText: names.renamed }));
}

/** Removing a search keeps its applications. With no search left the list is as it was. */
async function removed(page: Page, say: Say, names: Names, language: string) {
  await list(page)
    .getByRole("link", { name: /Seed Librarian/u })
    .click();
  const move = page
    .locator("[data-part=record]")
    .getByRole("combobox", { name: say("searches.move") });
  await shown(move);
  for (const each of [names.renamed, names.maps]) {
    await heading(page, each).click({ button: "right" });
    await option(page, say("searches.remove")).click();
    const ask = page.getByRole("alertdialog");
    await shown(ask.getByText(say("searches.removeReason")));
    if (each === names.maps) await page.screenshot({ path: join(shots, `${language}-remove.png`) });
    await ask.getByRole("button", { name: say("searches.removeYes"), exact: true }).click();
    await shown(heading(page, each), { state: "hidden" });
    if (each === names.maps) continue;
    // The open record says at once that its application is in no search now.
    await move.click();
    await shown(page.getByRole("option", { name: say("searches.none"), selected: true }));
    await page.keyboard.press("Escape");
  }
  assert.equal((await headings(page)).length, 0);
  assert.equal(await working(page).getByRole("listitem").count(), 4);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`job searches hold applications in ${language}`, LIMIT, async () => {
    const data = freshFolder(`job-searches-${language}`);
    await seed(data);
    const settings = { language, appearance } as const;
    const say = messagesOf(language);
    const names = NAMES[language];
    let app = await startApp(data, settings);
    try {
      await setPageSize(app.page, { width: 1280, height: 768 });
      await made(app.page, say, names, language);
      await moved(app.page, say, names, language);
      await app.page.screenshot({ path: join(shots, `${language}-groups.png`) });
      // The number shortcuts count the rows as they stand in the folders.
      await app.page.keyboard.press("ControlOrMeta+3");
      await shown(title(app.page).filter({ hasText: "Garden Planner" }));
      await folds(app.page, say, names, language);
      await renamed(app.page, say, names, language);
      await app.close();
      app = await startApp(data, settings);
      await setPageSize(app.page, { width: 1280, height: 768 });
      await shown(heading(app.page, names.maps));
      assert.equal(await heading(app.page, names.maps).getAttribute("aria-expanded"), "false");
      await filtered(app.page, say, names, language);
      await startsInside(app.page, say, names, language);
      await removed(app.page, say, names, language);
    } finally {
      await app.close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
