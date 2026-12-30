// The links and commands of the preview's pages: each opens the page it names, or says that the
// preview does not draw it.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/preview-links");

const press = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).first().click();
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

/** Presses the link `name` and waits for the page `title` that the preview says it does not draw. */
async function opensMissing(page: Page, say: Say, [name, title]: readonly [string, string]) {
  await press(page, name);
  await shown(heading(page, title));
  await shown(page.getByText(say("preview.notDrawn"), { exact: true }));
}

async function missingPages(page: Page, say: Say, base: string) {
  const setup = `${base}settings/general`;
  await openScreen(page, setup);
  await opensMissing(page, say, [say("setup.open"), say("setup.name")]);
  await opensMissing(page, say, [say("frame.find"), say("frame.find")]);
  await openScreen(page, `${base}cv/empty`);
  await opensMissing(page, say, [say("cvBuild.build"), say("cvBuild.title")]);
}

for (const language of ["en", "ar"] as const)
  void test(`in ${language}, a preview link to a page not drawn says which`, LIMIT, async () => {
    const app = await startApp(freshFolder(`preview-missing-${language}`), {
      language,
      appearance: "light",
    });
    try {
      const say = messagesOf(language);
      await setPageSize(app.page, { width: 1280, height: 800 });
      await missingPages(app.page, say, "");
      await app.page.screenshot({ path: join(shots, `${language}-missing.png`) });
      await missingPages(app.page, say, "first/");
      // A first run has no CV to compare a file with, so each step of the import is its first one.
      for (const step of ["first/cv/import", "first/cv/import/review"]) {
        await openScreen(app.page, step);
        await shown(heading(app.page, say("import.title")));
        assert.equal(await app.page.getByText("React", { exact: true }).count(), 0);
      }
    } finally {
      await app.close();
    }
  });

/** The unused CV opens again from its own row, and its form opens on it. */
async function unusedCv(page: Page) {
  await openScreen(page, "cv/unused");
  await page.locator('main a[href="#preview/cv/support"]').click();
  await page.locator('main a[href="#preview/cv/support/edit"]').click();
  await shownWhen(page, () => location.hash === "#preview/cv/support/edit");
  await shown(page.locator("main input").first());
  assert.equal(await page.locator("main input").first().inputValue(), "Support tools");
}

/**
 * What the person writes on one drawn page stays out of the message box of the next. It opens by its
 * address alone, as from a link, since a new document would hold no draft anyway.
 */
async function ownDrafts(page: Page, say: Say) {
  const box = page.getByRole("textbox", { name: say("composer.label") });
  for (const [from, next] of [
    ["workspace/kestrel", "workspace/orchard"],
    ["workspace/kestrel", "workspace/kestrel/agentWaits"],
    ["workspace/new", "workspace/new/outside"],
  ] as const) {
    await openScreen(page, from);
    await box.fill("Lead with the map work.");
    await box.evaluate((element) => element.setAttribute("data-before", ""));
    await page.evaluate((to) => {
      location.hash = `#preview/${to}`;
    }, next);
    await shownWhen(page, () => document.querySelector("[data-before]") === null);
    assert.equal(await box.inputValue(), "", next);
  }
}

void test(
  "in en, a preview page's CV, agent and report are what its links name",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("preview-links"), {
      language: "en",
      appearance: "light",
    });
    try {
      const { page } = app;
      const say = messagesOf("en");
      await setPageSize(page, { width: 1280, height: 800 });
      await unusedCv(page);
      await ownDrafts(page, say);
      await openScreen(page, "workspace/kestrel/agent");
      await shown(page.getByRole("button", { name: say("browser.takeControl"), exact: true }));
      await page.screenshot({ path: join(shots, "agent.png") });
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("dialog").getByRole("combobox").fill("GitHub");
      await shown(page.getByRole("option", { name: say("settings.data.report"), exact: true }));
      await page.keyboard.press("Enter");
      const report = page.getByRole("dialog", { name: say("report.title"), exact: true });
      await shown(report);
      await report.getByRole("button", { name: say("report.close"), exact: true }).click();
      await shown(report, { state: "hidden" });
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
