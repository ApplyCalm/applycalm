// The live CVs page on the workspace's own CVs (PRD, Screens; DESIGN.md, The CVs page). A CV the
// import keeps is listed in cv-import.e2e.ts, whose journey makes one.
import { test } from "node:test";
import { freshFolder, LIMIT, setPageSize, startApp, STEP_MS, watchFront } from "./app.ts";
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
        await app.page.getByText(say("cvs.none"), { exact: true }).waitFor({ timeout: STEP_MS });
        await app.page.getByRole("button", { name: say("cvs.add") }).click();
        await app.page.locator('[data-screen="cv/import"]').waitFor({ timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
