// Saving a job page from the browser toolbar's Save this job button (PRD, Journey B step 1; §6.2).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, JOB } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const EMPLOYER_LINK = forms.pageUrl("employer");
const FORM_LINK = forms.pageUrl("greenhouse");
const CALLS = firstTurnCalls(FORM_LINK);

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Save this job stays disabled until a page opens, then starts a run for it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`save-job-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(CALLS)}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        const save = page.getByRole("button", { name: say("browser.saveJob") });
        await shown(save);
        assert.equal(await save.isDisabled(), true);

        const address = page.getByRole("textbox", { name: say("browser.address") });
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

        await save.click();
        await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
        assert.match(await page.evaluate(() => location.hash), /^#workspace\/\d+$/);
        assert.equal(
          forms.requests.some((request) => request.submit),
          false,
        );
      } finally {
        await app.close();
      }
    },
  );
}

after(() => {
  neverInFront();
});
