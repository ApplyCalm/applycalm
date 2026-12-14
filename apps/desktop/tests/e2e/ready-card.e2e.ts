// The Ready-to-submit card in the real app (DESIGN.md, "Actions of the working screen"): its
// "Review the form" is the step the form waits on, so it is the one main action, and it brings the
// form's tab back on show. Mark as applied stays in the header for after Submit.
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import {
  browserBar,
  handoff,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
  upload,
} from "./fill-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");
// The card's pictures, kept in apps/desktop/dist/e2e/ready-card for the owner.
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "ready-card",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
// Made-up data only (AGENTS.md, rule 8).
const READY_TURN = {
  calls: [
    read,
    type("First name *", "Rana"),
    upload("Resume/CV *", "resume.pdf"),
    handoff("ready_to_submit", "I filled your name and attached your CV. Read the form."),
  ],
};

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Review the form is the ready form's one main action, and it brings the form's tab back on show`,
    LIMIT,
    async () => {
      const app = await appWith(
        `ready-review-${language}`,
        language,
        turnsIn(language, FORM, [READY_TURN]),
      );
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say, FORM);
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await shown(ready, { timeout: STEP_MS });
        await untilEnded(page, "ended");
        // The person opened another page, so the form's tab is not on show.
        await tabPage(app, FORM).evaluate(() => window.open("/account") !== null);
        const onShow = (title: string) =>
          browserBar(page).locator("[aria-current=true]", { hasText: title });
        await shown(onShow("Orchard Lane account"));
        const review = ready.getByRole("button", { name: say("ready.review") });
        await review.click();
        await shown(onShow("Job Application for Support Engineer at Orchard Lane"));
        assert.equal(await review.evaluate((button) => button.matches(".bg-accent")), true);
        const header = page.locator("header");
        await shown(header.getByRole("button", { name: say("workspace.markApplied") }));
        assert.equal(await header.locator("button.bg-accent").count(), 0);
        for (const appearance of ["light", "dark"] as const) {
          await page.evaluate(
            (chosen) => window.applycalm.changeSettings({ appearance: chosen }),
            appearance,
          );
          await shownWhen(
            page,
            ({ look }) => matchMedia("(prefers-color-scheme: dark)").matches === (look === "dark"),
            { look: appearance },
          );
          await page.screenshot({ path: join(shots, `${language}-${appearance}.png`) });
        }
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
