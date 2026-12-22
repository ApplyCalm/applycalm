// The live CVs page on the workspace's own CVs (PRD, Screens; DESIGN.md, The CVs page). A CV the
// import keeps is listed in cv-import.e2e.ts, whose journey makes one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { appWith, importCvs, importTurn, LUMEN } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, with no CV yet the CVs page says so, and Add CV opens the import`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`cvs-empty-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        await setPageSize(app.page, { width: 1280, height: 800 });
        await app.page
          .locator("[data-part=sidebar]")
          .getByRole("link", { name: say("frame.cv") })
          .click();
        await shown(app.page.getByText(say("cvs.none"), { exact: true }), { timeout: STEP_MS });
        await app.page.getByRole("button", { name: say("cvs.add") }).click();
        await shown(app.page.locator('[data-screen="cv/import"]'), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, each CV opens from the list, and its entry opens in My profile`,
    LIMIT,
    async () => {
      const app = await appWith(`cvs-open-${language}`, language, [importTurn(language)]);
      const { page } = app;
      const say = messagesOf(language);
      try {
        await importCvs(page);
        await setPageSize(page, { width: 1280, height: 800 });
        await page
          .locator("[data-part=sidebar]")
          .getByRole("link", { name: say("frame.cv") })
          .click();
        // The ids importCvs checks. The page opens on one of them, so both are pressed.
        for (const [id, name] of [
          ["1", "Maps"],
          ["2", "Support"],
        ] as const) {
          const row = page.locator(`[data-part=list] a[href="#cv/${id}"]`);
          await row.click();
          await shown(page.locator(`[data-screen="cv/${id}"]`), { timeout: STEP_MS });
          await shown(row.and(page.locator("[aria-current]")));
          await shown(
            page.locator("[data-part=record]").getByRole("heading", { name, exact: true }),
          );
        }
        await page.locator('[data-part=record] a[href="#profile/1"]').click();
        await shown(page.locator('[data-screen="profile/1"]'), { timeout: STEP_MS });
        assert.equal(
          await page.getByLabel(say("job.company"), { exact: true }).inputValue(),
          LUMEN[language].org,
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
