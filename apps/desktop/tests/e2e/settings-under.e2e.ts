// Work that ends just after Settings opens over the page: a link sent from a new application, a
// tab saved as a job, a CV import's Save, and a move out of work and back. The page stays drawn
// under Settings, so the page the work opens is the page that Close goes back to. In English and
// Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts settings-under
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  shownAt,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { dropFiles } from "./cv-drop.ts";
import { appWith, IMPORT_TURN } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const EMPLOYER_LINK = forms.pageUrl("employer");
const FORM_LINK = forms.pageUrl("greenhouse");
const LANGUAGES = ["en", "ar"] as const satisfies readonly Language[];

/** Presses `control` and opens Settings in the same task, so the work's end comes under it. */
const pressUnderSettings = (control: Locator) =>
  control.evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("The control is not an element");
    element.click();
    location.hash = "settings/general";
  });

/** Closes the Settings window, which must still show over the page. */
async function closeSettings(page: Page, say: Say): Promise<void> {
  const settings = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
  await shown(settings.locator("[data-section=general]"));
  await settings.getByRole("button", { name: say("settings.close") }).click();
}

/** A fresh app in `language` whose fake harness answers the job's first turn. */
function startWithJob(name: string, language: Language): Promise<RunningApp> {
  const userData = freshFolder(`${name}-${language}`);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM_LINK))}\n`);
  return startApp(userData, { language, appearance: "light" });
}

/** Runs `journey` in English and in Arabic, each on a fresh app that `open` starts. */
function inBoth(
  title: string,
  open: (language: Language) => Promise<RunningApp>,
  journey: (page: Page, say: Say) => Promise<void>,
): void {
  for (const language of LANGUAGES)
    void test(`in ${language}, ${title}`, LIMIT, async () => {
      const app = await open(language);
      try {
        await journey(app.page, messagesOf(language));
      } finally {
        await app.close();
      }
    });
}

inBoth(
  "a link sent as Settings opens opens its application when Settings closes",
  (language) => startWithJob("settings-under-send", language),
  async (page, say) => {
    const box = page.getByRole("textbox", { name: say("composer.label") });
    await shown(box);
    await box.fill(EMPLOYER_LINK);
    await pressUnderSettings(page.getByRole("button", { name: say("composer.send") }));
    await siteCard(page, say, FORM_LINK);
    await closeSettings(page, say);
    await shownAt(page, /#workspace\/\d+$/, { timeout: STEP_MS });
    await siteCard(page, say, FORM_LINK);
  },
);

inBoth(
  "a tab saved as Settings opens opens its application when Settings closes",
  (language) => startWithJob("settings-under-save", language),
  async (page, say) => {
    const address = page.getByRole("textbox", { name: say("browser.address") });
    await shown(address);
    await address.fill(EMPLOYER_LINK);
    await address.press("Enter");
    await shown(page.getByRole("button", { name: "Careers at Orchard Lane" }));
    await shownWhen(
      page,
      ({ label }) => {
        const button = [...document.querySelectorAll("button")].find(
          (candidate) => candidate.getAttribute("aria-label") === String(label),
        );
        return button instanceof HTMLButtonElement && !button.disabled;
      },
      { label: say("browser.saveJob") },
    );
    await pressUnderSettings(page.getByRole("button", { name: say("browser.saveJob") }));
    // The page behind the window is inert, which hides it from a search by role.
    const role = page.getByRole("heading", { name: JOB.role, includeHidden: true });
    await shown(role, { timeout: STEP_MS });
    await closeSettings(page, say);
    await shownAt(page, /#workspace\/\d+$/, { timeout: STEP_MS });
    await shown(role, { timeout: STEP_MS });
  },
);

inBoth(
  "a CV import saved as Settings opens opens My profile when Settings closes",
  (language) => appWith(`settings-under-import-${language}`, language, [IMPORT_TURN]),
  async (page, say) => {
    await page
      .locator("[data-part=sidebar]")
      .getByRole("link", { name: say("frame.cv") })
      .click();
    await page.getByRole("button", { name: say("cvs.add") }).click();
    await shown(page.locator('[data-screen="cv/import"]'), { timeout: STEP_MS });
    // Both files the turn's CVs name, in one drop, each read before Find.
    await dropFiles(page, ["maps.pdf", "support.pdf"]);
    const read = page.getByText(say("import.read"), { exact: true });
    await shown(read.nth(1), { timeout: STEP_MS });
    await page.getByRole("button", { name: say("import.find") }).click();
    await shown(page.getByText(say("import.found"), { exact: true }), { timeout: STEP_MS });
    await pressUnderSettings(page.getByRole("button", { name: say("import.save") }));
    const profile = page.locator('[data-screen="profile"]');
    await shown(profile, { timeout: STEP_MS });
    await closeSettings(page, say);
    await shownAt(page, /#profile$/);
    await shown(profile);
  },
);

inBoth(
  "a move out of work, and one back, made as Settings opens open their pages when it closes",
  (language) => startWithJob("settings-under-move", language),
  async (page, say) => {
    await send(page, say, EMPLOYER_LINK);
    await siteCard(page, say, FORM_LINK);
    const id = shownId(page);
    await page.locator('header [data-part="status"]').click();
    await pressUnderSettings(page.getByRole("option", { name: say("status.archived") }));
    const record = page.locator('section[data-part="record"]');
    await shown(record, { timeout: STEP_MS });
    // The page waits behind Settings, also once the list the move was made in has gone.
    await shownWhen(page, () => document.querySelector("[role=listbox]") === null);
    assert.equal(await record.evaluate((part) => part.closest("[inert]") !== null), true);
    await closeSettings(page, say);
    await shownAt(page, new RegExp(`#applications/${id}$`), { timeout: STEP_MS });
    await record.locator('[data-part="status"]').click();
    await pressUnderSettings(page.getByRole("option", { name: say("status.inProgress") }));
    const workspace = page.locator(`[data-screen="workspace/${id}"]`);
    await shown(workspace, { timeout: STEP_MS });
    await closeSettings(page, say);
    await shownAt(page, new RegExp(`#workspace/${id}$`), { timeout: STEP_MS });
    await shown(workspace);
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
