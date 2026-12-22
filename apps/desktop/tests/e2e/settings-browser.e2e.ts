// Settings' Browser on the person's own data (PRD, Screens): the look they pick for the pages of
// the browser is saved, and Remove forgets an employer site they confirmed.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, openSettings, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, JOB } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const PAGES = { link: forms.pageUrl("employer"), form: forms.pageUrl("greenhouse") };
const TURNS = [IMPORT_TURN, { calls: firstTurnCalls(PAGES.form) }, FIT_TURN];

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Settings keeps the look of the browser's pages, and Remove forgets a confirmed site`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await appWith(`settings-browser-${language}`, language, TURNS);
      const { page } = app;
      const sites = () => page.evaluate(() => window.applycalm.listConfirmedSites());
      try {
        await importCvs(page);
        await toFitCard(page, say, PAGES);
        const domain = new URL(PAGES.form).hostname;
        assert.deepEqual(
          (await sites()).map((site) => site.domain),
          [domain],
        );

        await openSettings(page, "browser");
        const section = page.locator("[data-section=browser]");
        const dark = section
          .getByRole("radiogroup", { name: say("settings.browserLook.label") })
          .getByRole("radio", { name: say("browser.lookDark"), exact: true });
        await dark.click();
        await shown(dark.and(page.locator("[aria-checked=true]")));
        const saved = await page.evaluate(() => window.applycalm.getSettings());
        assert.equal(saved.settings.browserLook, "dark");

        await shown(section.getByRole("heading", { name: domain, exact: true }));
        await shown(section.getByText(JOB.company));
        await section.getByRole("button", { name: say("settings.sites.revoke") }).click();
        await shown(section.getByText(say("settings.sites.none")), { timeout: STEP_MS });
        assert.deepEqual(await sites(), []);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
