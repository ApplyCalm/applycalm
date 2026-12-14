// A job started just before Settings opens over the page: a link sent from a new application, or
// a tab saved as a job. The page stays drawn under Settings, so the application the job opens is
// the page that Close goes back to. In English, as the language changes nothing here.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts settings-under
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  shownAt,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, JOB, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const EMPLOYER_LINK = forms.pageUrl("employer");
const FORM_LINK = forms.pageUrl("greenhouse");
const say = messagesOf("en");

/** Presses `button` and opens Settings in the same task, so the job's answer comes under it. */
const pressUnderSettings = (button: Locator) =>
  button.evaluate((element) => {
    if (!(element instanceof HTMLButtonElement)) throw new Error("The control is not a button");
    element.click();
    location.hash = "settings/general";
  });

/** Closes the Settings window, once it shows. */
async function closeSettings(page: Page): Promise<void> {
  const settings = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
  await shown(settings.locator("[data-section=general]"));
  await settings.getByRole("button", { name: say("settings.close") }).click();
}

/** A fresh app whose fake harness answers the job's first turn. */
function startWithJob(name: string) {
  const userData = freshFolder(name);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM_LINK))}\n`);
  return startApp(userData, { language: "en", appearance: "light" });
}

void test(
  "a link sent as Settings opens opens its application when Settings closes",
  LIMIT,
  async () => {
    const app = await startWithJob("settings-under-send");
    try {
      const { page } = app;
      const box = page.getByRole("textbox", { name: say("composer.label") });
      await shown(box);
      await box.fill(EMPLOYER_LINK);
      await pressUnderSettings(page.getByRole("button", { name: say("composer.send") }));
      await closeSettings(page);
      await shownAt(page, /#workspace\/\d+$/, { timeout: STEP_MS });
      await siteCard(page, say, FORM_LINK);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a tab saved as Settings opens opens its application when Settings closes",
  LIMIT,
  async () => {
    const app = await startWithJob("settings-under-save");
    try {
      const { page } = app;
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
      await closeSettings(page);
      await shownAt(page, /#workspace\/\d+$/, { timeout: STEP_MS });
      await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
