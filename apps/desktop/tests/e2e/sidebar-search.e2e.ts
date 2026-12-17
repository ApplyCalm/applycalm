// The search at the top of the sidebar, over every application, as T3 Code's sidebar search
// (Question 117). The Applications page's own search is tested in applications-live.e2e.ts.
import assert from "node:assert/strict";
import { mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, type NewApplication } from "@applycalm/core/applications";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownAt,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const USUAL = { width: 1280, height: 800 } as const;
const SMALLEST = { width: 960, height: 640 } as const;
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "shots");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const orchard = (roleTitle: string, status: NewApplication["status"]): NewApplication => ({
  company: "Orchard Lane",
  roleTitle,
  location: null,
  sourceUrl: `http://127.0.0.1:1/orchard-lane/${roleTitle.toLowerCase().replace(" ", "-")}`,
  status,
});
const KESTREL: NewApplication = {
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  location: "Remote",
  sourceUrl: "http://127.0.0.1:1/kestrel-maps/frontend",
  status: "needs_you",
};
const SEEDED = [
  orchard("Support Engineer", "in_progress"),
  orchard("Billing Analyst", "applied"),
  orchard("Garden Planner", "archived"),
  orchard("Tree Surgeon", "in_progress"),
  KESTREL,
];

/** Keeps the made-up applications, the tree surgeon's posting closed, and gives their ids. */
async function seed(folder: string): Promise<number[]> {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const layer = storageLayer(workspace);
  const ids = await Effect.runPromise(
    Effect.provide(Effect.all(SEEDED.map(addApplication)), layer),
  );
  const closed = ids[3];
  if (closed === undefined) throw new Error("No application kept");
  await Effect.runPromise(Effect.provide(keepPostingAnswer(closed, "closed"), layer));
  return ids;
}

const docked = (page: Page) => page.locator("[data-part=sidebar-dock] [data-part=sidebar]");
const overlay = (page: Page) => page.locator("[data-overlay] [data-part=sidebar]");
const fieldOf = (sidebar: Locator, say: Say) =>
  sidebar.getByRole("searchbox", { name: say("frame.searchLabel") });
const resultsOf = (sidebar: Locator, say: Say) =>
  sidebar.getByRole("navigation", { name: say("frame.searchResults") });
const workingOn = (sidebar: Locator) => sidebar.locator("nav[aria-labelledby]");
const roles = (list: Locator) => list.locator("li [data-role]").allTextContents();

/** The text colours of the role and of the company under it, on the result whose role is `role`. */
const coloursOf = (results: Locator, role: string) =>
  results
    .locator("a")
    .filter({ hasText: role })
    .evaluate((row) =>
      ["[data-role]", "[data-company]"].map((part) => {
        const found = row.querySelector(part);
        return found === null ? "" : getComputedStyle(found).color;
      }),
    );

/** Searches every application, and finds them in one list in place of Working on. */
async function searchAll(page: Page, say: Say): Promise<void> {
  const sidebar = docked(page);
  const field = fieldOf(sidebar, say);
  await shown(field, { timeout: STEP_MS });
  assert.equal(await field.getAttribute("placeholder"), say("frame.search"));
  assert.equal(await sidebar.getByRole("button", { name: say("frame.clearSearch") }).count(), 0);
  await field.fill("orchard");
  const results = resultsOf(sidebar, say);
  await shown(results.locator("li").nth(3), { timeout: STEP_MS });
  assert.deepEqual((await roles(results)).toSorted(), [
    "Billing Analyst",
    "Garden Planner",
    "Support Engineer",
    "Tree Surgeon",
  ]);
  assert.equal(await workingOn(sidebar).count(), 0);
  // Applied, archived and a posting closed before applying are settled, as T3 Code greys them.
  assert.deepEqual(
    (await results.locator("a[data-settled] [data-role]").allTextContents()).toSorted(),
    ["Billing Analyst", "Garden Planner", "Tree Surgeon"],
  );
  const [settledRole, settledCompany] = await coloursOf(results, "Garden Planner");
  assert.equal(settledRole, settledCompany);
  const [openRole, openCompany] = await coloursOf(results, "Support Engineer");
  assert.notEqual(openRole, openCompany);
}

/** The clear button and Escape each empty the field, and a search with no match says so. */
async function clearAndMiss(page: Page, say: Say): Promise<void> {
  const sidebar = docked(page);
  const field = fieldOf(sidebar, say);
  await sidebar.getByRole("button", { name: say("frame.clearSearch") }).click();
  assert.equal(await field.inputValue(), "");
  assert.equal(await field.evaluate((input) => input === document.activeElement), true);
  await shown(workingOn(sidebar).locator("li").first());
  await field.fill("no such words");
  await shown(sidebar.getByText(say("applications.noMatch"), { exact: true }));
  await field.press("Escape");
  await shown(workingOn(sidebar).locator("li").first());
  assert.equal(await field.inputValue(), "");
}

/** A result opens as a row of the sidebar does, and the search stays, as T3 Code's. */
async function openResults(page: Page, say: Say, garden: number | undefined): Promise<void> {
  await fieldOf(docked(page), say).fill("garden");
  await resultsOf(docked(page), say)
    .getByRole("link", { name: /Garden Planner/ })
    .click();
  await shownAt(page, new RegExp(`#applications/${garden}$`));
  const record = page.locator('section[data-part="record"]');
  await shown(record.getByRole("heading", { name: "Garden Planner" }));
  assert.equal(await fieldOf(docked(page), say).inputValue(), "garden");
  await fieldOf(docked(page), say).fill("support");
  await resultsOf(docked(page), say)
    .getByRole("link", { name: /Support Engineer/ })
    .click();
  await shown(page.locator("[data-part=agent] h1").filter({ hasText: "Support Engineer" }), {
    timeout: STEP_MS,
  });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the sidebar's search lists every matching application in place of Working on, settled ones greyed`,
    LIMIT,
    async () => {
      const folder = freshFolder(`sidebar-search-${language}`);
      const ids = await seed(folder);
      const app = await startApp(folder, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        await setPageSize(app.page, USUAL);
        await searchAll(app.page, say);
        await clearAndMiss(app.page, say);
        await openResults(app.page, say, ids[2]);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, the sidebar over a narrow window has the search, and Escape clears it before it hides the sidebar`,
    LIMIT,
    async () => {
      const folder = freshFolder(`sidebar-search-overlay-${language}`);
      await seed(folder);
      const app = await startApp(folder, { language, appearance: "dark" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, SMALLEST);
        await page.locator("[data-part=sidebar-button]").click();
        const sidebar = overlay(page);
        const field = fieldOf(sidebar, say);
        await shown(field, { timeout: STEP_MS });
        await field.fill("orchard");
        await shown(resultsOf(sidebar, say).locator("li").nth(3), { timeout: STEP_MS });
        await field.press("Escape");
        await shown(workingOn(sidebar).locator("li").first());
        assert.equal(await field.inputValue(), "");
        assert.equal(await page.locator("[data-overlay]").count(), 1);
        await field.press("Escape");
        await shown(page.locator("[data-overlay]"), { state: "detached" });

        await page.locator("[data-part=sidebar-button]").click();
        await fieldOf(overlay(page), say).fill("kestrel");
        await resultsOf(overlay(page), say)
          .getByRole("link", { name: /Frontend Engineer/ })
          .click();
        await shown(page.locator("[data-overlay]"), { state: "detached" });
        await shown(page.locator("[data-part=agent] h1").filter({ hasText: "Frontend Engineer" }), {
          timeout: STEP_MS,
        });
      } finally {
        await app.close();
      }
    },
  );
}

/** The search's pictures in both themes, beside the panes and over them, for a designer to read. */
for (const language of ["en", "ar"] as const) {
  for (const appearance of ["light", "dark"] as const) {
    void test(
      `in ${language} and ${appearance}, the search draws at both sizes`,
      LIMIT,
      async () => {
        const folder = freshFolder(`sidebar-search-pictures-${language}-${appearance}`);
        await seed(folder);
        const app = await startApp(folder, { language, appearance });
        const say = messagesOf(language);
        const name = `sidebar-search-${language}-${appearance}`;
        try {
          const { page } = app;
          await setPageSize(page, USUAL);
          await fieldOf(docked(page), say).fill("orchard");
          await shown(resultsOf(docked(page), say).locator("li").nth(3), { timeout: STEP_MS });
          await page.screenshot({ path: join(shots, `${name}-usual.png`) });
          await setPageSize(page, SMALLEST);
          await page.locator("[data-part=sidebar-button]").click();
          // The words stay as the sidebar moves over the panes, as they are kept above the pages.
          await shown(resultsOf(overlay(page), say).locator("li").nth(3), { timeout: STEP_MS });
          assert.equal(await fieldOf(overlay(page), say).inputValue(), "orchard");
          await page.screenshot({ path: join(shots, `${name}-smallest.png`) });
        } finally {
          await app.close();
        }
      },
    );
  }
}

void test("a search that fails says so in the sidebar", LIMIT, async () => {
  const folder = freshFolder("sidebar-search-failed");
  await seed(folder);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const say = messagesOf("en");
  try {
    const { page } = app;
    await setPageSize(page, USUAL);
    const field = fieldOf(docked(page), say);
    await shown(field, { timeout: STEP_MS });
    // The search reads the workspace folder's real path, which is gone once the folder moves.
    renameSync(join(folder, "workspace"), join(folder, "workspace-moved"));
    await field.fill("orchard");
    await shownWhen(
      page,
      ({ words }) =>
        document.querySelector("[data-part=sidebar] [role=alert]")?.textContent === words,
      { words: say("applications.searchFailed") },
      { timeout: STEP_MS },
    );
    await field.press("Escape");
    await shown(workingOn(docked(page)).locator("li").first());
    renameSync(join(folder, "workspace-moved"), join(folder, "workspace"));
    // Pasting the same words must not briefly bring back the old failure.
    const alerts = await docked(page).evaluateHandle((sidebar) => {
      const seen: string[] = [];
      const observer = new MutationObserver(() => {
        if (sidebar.querySelector("[role=alert]")) seen.push("alert");
      });
      observer.observe(sidebar, { childList: true, subtree: true });
      return { seen, observer };
    });
    await field.fill("orchard");
    await shown(resultsOf(docked(page), say).locator("li").nth(3));
    assert.deepEqual(
      await alerts.evaluate(({ seen, observer }) => {
        observer.disconnect();
        return seen;
      }),
      [],
    );
    await alerts.dispose();
  } finally {
    await app.close();
  }
});

void test("a visible result ages while the search stays open", LIMIT, async () => {
  const folder = freshFolder("sidebar-search-age");
  await seed(folder);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const say = messagesOf("en");
  try {
    const sidebar = docked(app.page);
    await fieldOf(sidebar, say).fill("garden");
    const result = resultsOf(sidebar, say).getByRole("link", { name: /Garden Planner/ });
    await shown(result.getByText("0m", { exact: true }));
    await shown(result.getByText("1m", { exact: true }), { timeout: 85_000 });
    assert.equal(await fieldOf(sidebar, say).inputValue(), "garden");
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
