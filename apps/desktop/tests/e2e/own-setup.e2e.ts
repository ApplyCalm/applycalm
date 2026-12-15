// Own-setup override end-to-end (ARCHITECTURE §3.3): off by default, requires confirming a plain
// warning in live Settings, persists across reads, and badges threads started that way. A run's
// first turn stays locked, so the badge shows from the turn after the site (Question 72).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { openSettings, shown, watchFront } from "./app.ts";
import { appWith, FIT_TURN, fitCard, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { firstTurnCalls, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const TURNS = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, FIT_TURN];

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, enabling own setup requires confirmation and badges runs started that way after the first turn`, async () => {
    const say = messagesOf(language);
    const running = await appWith(`own-setup-${language}`, language, TURNS);
    try {
      const { page } = running;
      await importCvs(page);
      await openSettings(page, "advanced");
      const advanced = page.locator('[data-part="advanced-settings"]');
      await shown(advanced);

      await advanced.getByRole("button", { name: say("settings.advanced.turnOn") }).click();
      const warning = page.locator('[data-part="own-setup-warning"]');
      await shown(warning);
      await warning.getByRole("button", { name: say("settings.advanced.confirm") }).click();
      await shown(advanced.getByRole("button", { name: say("settings.advanced.turnOff") }));

      const loaded = await page.evaluate(() => window.applycalm.getSettings());
      assert.equal(loaded.settings.ownSetup, true);

      await page.evaluate(() => {
        location.hash = "#workspace";
      });
      await page.getByLabel(say("composer.label")).fill(LINK);
      await page.getByRole("button", { name: say("composer.send") }).click();
      const card = await siteCard(page, say, FORM);
      const badge = page.locator('[data-part="own-setup-badge"]');
      assert.equal(await badge.count(), 0);

      await card.getByRole("button", { name: say("site.confirm") }).click();
      await fitCard(page, say);
      await shown(badge);
      assert.equal(await badge.textContent(), say("workspace.ownSetup"));
    } finally {
      await running.close();
    }
  });
}

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
