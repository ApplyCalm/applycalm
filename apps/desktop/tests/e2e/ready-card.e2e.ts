// The Ready-to-submit card in the real app (DESIGN.md, "Actions of the working screen"): its
// "Review the form" is the step the form waits on, so it is the one main action, and it brings the
// form's tab back on show. Mark as applied stays in the header for after Submit. The card shows
// a picture of the form as the agent handed it over, which the app keeps (PRD, Journey B step 8).
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import type { Locator, Page } from "playwright-core";
import { LIMIT, shown, shownWhen, startApp, STEP_MS, watchFront } from "./app.ts";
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
import { shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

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
        await checkPicture(ready, say);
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

/** The ready card's picture: a picture the page drew from the form's tab, not a drawing. */
async function checkPicture(ready: Locator, say: Say): Promise<void> {
  const picture = ready.getByRole("img", { name: say("ready.picture") });
  await shown(picture, { timeout: STEP_MS });
  const drawn = await picture.evaluate(async (image) => {
    if (!(image instanceof HTMLImageElement)) return "not a picture";
    await image.decode();
    return `${image.src.slice(0, 22)} ${image.naturalWidth > 0}`;
  });
  assert.equal(drawn, "data:image/png;base64, true");
}

/** The PNG files in the folder of every application, any of which an upload may send. */
const picturesInFolders = (userData: string) =>
  readdirSync(join(userData, "workspace", "applications"), {
    recursive: true,
    encoding: "utf8",
  }).filter((name) => name.endsWith(".png"));

/** Opens application `id` from the Applications list, as after the app started again. */
async function openAgain(page: Page, id: string): Promise<void> {
  await page.evaluate(() => {
    location.hash = "#applications";
  });
  await shown(page.locator("main li").first(), { timeout: STEP_MS });
  await page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
}

void test(
  "the ready card shows the form as it was handed over, kept outside the folder uploads read, also after the app starts again",
  LIMIT,
  async () => {
    const app = await appWith("ready-picture", "en", turnsIn("en", FORM, [READY_TURN]));
    const say = messagesOf("en");
    const card = (page: Page) => page.locator("article").filter({ hasText: say("ready.filled") });
    let id = "";
    try {
      await toFill(app.page, say, FORM);
      await shown(card(app.page), { timeout: STEP_MS });
      await untilEnded(app.page, "ended");
      await checkPicture(card(app.page), say);
      id = shownId(app.page);
    } finally {
      await app.close();
    }
    assert.deepEqual(picturesInFolders(app.userData), []);
    const again = await startApp(app.userData, { language: "en", appearance: "light" });
    try {
      await openAgain(again.page, id);
      await checkPicture(card(again.page), say);
    } finally {
      await again.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
