// The Ready-to-submit card in the real app (DESIGN.md, "Actions of the working screen"): its
// "Review the form" is the step the form waits on, so it is the one main action, and it brings the
// form's tab back on show. Mark as applied stays in the header for after Submit. The card shows
// a picture of the form as the agent handed it over, which the app keeps (PRD, Journey B step 8).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import type { Locator, Page } from "playwright-core";
import { LIMIT, type RunningApp, shown, shownWhen, startApp, STEP_MS, watchFront } from "./app.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import {
  browserBar,
  handoff,
  read,
  SUMMARY,
  tabPage,
  toFill,
  together,
  turnsIn,
  type,
  untilEnded,
  upload,
} from "./fill-steps.ts";
import { openAgain, send, shownId, toldData } from "./job-steps.ts";
import { ANSWER, DRAFT, WHY } from "./question-steps.ts";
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

void test(
  "in ar, Review the form is the ready form's one main action, and it brings the form's tab back on show",
  LIMIT,
  async () => {
    const app = await appWith("ready-review-ar", "ar", turnsIn("ar", FORM, [READY_TURN]));
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      const ready = page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(ready, { timeout: STEP_MS });
      await untilEnded(page, "ended");
      await checkPicture(ready, say, await formSize(app));
      // The person opened another page, so the form's tab is not on show.
      await tabPage(app, FORM).evaluate(() => window.open("/account") !== null);
      const onShow = (title: string) =>
        browserBar(page).locator("[aria-current=true]", { hasText: title });
      await shown(onShow("Orchard Lane account"));
      const review = ready.getByRole("button", { name: say("ready.review") });
      await review.click();
      await shown(onShow("Job Application for Support Engineer at Orchard Lane"));
      assert.equal(await ready.getByRole("status").count(), 0);
      assert.equal(await review.evaluate((button) => button.matches(".bg-action")), true);
      const header = page.locator("header");
      await shown(header.getByRole("button", { name: say("workspace.markApplied") }));
      assert.equal(await header.locator("button.bg-action").count(), 0);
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
        await page.screenshot({ path: join(shots, `ar-${appearance}.png`) });
      }
    } finally {
      await app.close();
    }
  },
);

/** The size in device pixels of the form's tab as it shows the form, which its picture has. */
const formSize = (app: RunningApp) =>
  tabPage(app, FORM).evaluate(() =>
    [innerWidth, innerHeight].map((side) => Math.round(side * devicePixelRatio)).join("x"),
  );

/**
 * The ready card's picture: one the page drew of the form's tab, at the tab's size, not a drawing
 * or a picture of the app's own window. Gives the picture's address, to find it again.
 */
async function checkPicture(ready: Locator, say: Say, size: string): Promise<string> {
  const picture = ready.getByRole("img", { name: say("ready.picture") });
  await shown(picture, { timeout: STEP_MS });
  const drawn = await picture.evaluate(async (image) => {
    if (!(image instanceof HTMLImageElement)) return { src: "", size: "not a picture" };
    await image.decode();
    return { src: image.src, size: `${image.naturalWidth}x${image.naturalHeight}` };
  });
  assert.equal(drawn.src.slice(0, 22), "data:image/png;base64,");
  assert.equal(drawn.size, size);
  return drawn.src;
}

/** The pictures of forms the app keeps, in the order the forms were handed over. */
function formPicturesOf(userData: string): string[] {
  const folder = join(userData, "workspace", "attachments");
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => /form-\d+-\d+\.png$/u.test(name))
    .toSorted()
    .map((name) => join(folder, name));
}

/** The PNG files in the folder of every application, any of which an upload may send. */
const picturesInFolders = (userData: string) =>
  readdirSync(join(userData, "workspace", "applications"), {
    recursive: true,
    encoding: "utf8",
  }).filter((name) => name.endsWith(".png"));

void test(
  "the ready card shows the form as it was handed over, kept outside the folder uploads read, also after the app starts again",
  LIMIT,
  async () => {
    const app = await appWith("ready-picture", "en", turnsIn("en", FORM, [READY_TURN]));
    const say = messagesOf("en");
    const card = (page: Page) => page.locator("article").filter({ hasText: say("ready.filled") });
    let id = "";
    let size = "";
    let kept = "";
    try {
      await toFill(app.page, say, FORM);
      await shown(card(app.page), { timeout: STEP_MS });
      await untilEnded(app.page, "ended");
      size = await formSize(app);
      kept = await checkPicture(card(app.page), say, size);
      id = shownId(app.page);
    } finally {
      await app.close();
    }
    assert.deepEqual(picturesInFolders(app.userData), []);
    const again = await startApp(app.userData, { language: "en", appearance: "light" });
    try {
      await openAgain(again.page, id);
      assert.equal(await checkPicture(card(again.page), say, size), kept);
      // The person opens the form again by its address. The card hears of the move, and says that the
      // page is open again and not that it is ready (gone-form.e2e.ts has its buttons).
      const field = again.page.getByRole("textbox", { name: say("browser.address") });
      await field.fill(FORM);
      await field.press("Enter");
      const form = "Job Application for Support Engineer at Orchard Lane";
      await shown(browserBar(again.page).locator("[aria-current=true]", { hasText: form }));
      await shown(card(again.page).getByText(say("ready.goneOpened"), { exact: true }), {
        timeout: STEP_MS,
      });
      const review = card(again.page).getByRole("button", { name: say("ready.review") });
      assert.equal(await review.count(), 0);
    } finally {
      await again.close();
    }
  },
);

void test(
  "two forms handed over as ready at once each keep their own picture, and only the last one leads",
  LIMIT,
  async () => {
    const both = {
      calls: [
        read,
        type("First name *", "Rana"),
        upload("Resume/CV *", "resume.pdf"),
        together(
          handoff("ready_to_submit", "I filled your name. Read the form."),
          handoff("ready_to_submit", "I attached your CV as well. Read the form."),
        ),
      ],
    };
    const app = await appWith("ready-two", "en", turnsIn("en", FORM, [both]));
    const say = messagesOf("en");
    try {
      await toFill(app.page, say, FORM);
      const cards = app.page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(cards.nth(1), { timeout: STEP_MS });
      await untilEnded(app.page, "ended");
      const size = await formSize(app);
      // Each card shows the file of its own handoff, as the tab may look the same at both.
      const files = formPicturesOf(app.userData);
      assert.equal(files.length, 2);
      for (const [index, file] of files.entries()) {
        const shownAs = await checkPicture(cards.nth(index), say, size);
        assert.equal(shownAs, `data:image/png;base64,${readFileSync(file).toString("base64")}`);
      }
      const reviews = cards.getByRole("button", { name: say("ready.review") });
      const leads = await reviews.evaluateAll((buttons) =>
        buttons.map((button) => button.matches(".bg-action")),
      );
      assert.deepEqual(leads, [false, true]);
    } finally {
      await app.close();
    }
  },
);

// The job link on localhost, a board's host the person does not confirm, and the agent's ways to
// it and to the form the person confirmed.
const BOARD = new URL(FORM);
BOARD.hostname = "localhost";
const toJob = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
const toForm = { name: "ac_browser_navigate", arguments: { target: { kind: "confirmed-form" } } };

/** The form pictures the app kept, of every application. */
const keptPictures = (userData: string) =>
  readdirSync(join(userData, "workspace", "attachments"), {
    recursive: true,
    encoding: "utf8",
  }).filter((name) => /form-\d+-\d+\.png$/u.test(name));

void test(
  "a form handed over as ready on a site the person has not confirmed keeps no picture",
  LIMIT,
  async () => {
    // The first turn asks, then hands over from the board's page. The answer starts the second,
    // which hands the confirmed form over, so its picture comes after the first's was judged.
    const offSite = {
      calls: [
        toForm,
        read,
        type("First name *", "Rana"),
        { name: "ac_ask_user", arguments: { question: WHY, draft: DRAFT } },
        toJob,
        handoff("ready_to_submit", "Read it."),
      ],
    };
    const onSite = { calls: [toForm, read, handoff("ready_to_submit", "Read the form.")] };
    const app = await appWith("ready-off-site", "en", turnsIn("en", FORM, [offSite, onSite]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: BOARD.href, form: FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      const feed = page.locator("[data-part=feed]");
      await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
      const cards = page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(cards.first(), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      const question = page.locator("article").filter({ hasText: say("question.title") });
      await question.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
      await question.getByRole("button", { name: say("question.send") }).click();
      await shown(cards.nth(1), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      await checkPicture(cards.nth(1), say, await formSize(app));
      assert.equal(await cards.first().getByRole("img").count(), 0);
      assert.equal(keptPictures(app.userData).length, 1);
    } finally {
      await app.close();
    }
  },
);

const readNew = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ newMessages: Schema.Array(Schema.String) })),
);

// The tab stays the person's once the form is ready (ARCHITECTURE §4.3), so their message starts
// no turn by itself: Hand back shows, and the fill turn it starts reads the message.
void test(
  "a message after the form is ready shows Hand back, and the fill turn it starts reads the message",
  LIMIT,
  async () => {
    const note = "Please write Rana as my preferred name too.";
    const again = { calls: [read, handoff("ready_to_submit", "I read your note. Read the form.")] };
    const app = await appWith("ready-message", "en", turnsIn("en", FORM, [READY_TURN, again]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      const ready = page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(ready, { timeout: STEP_MS });
      await untilEnded(page, "ended");
      const handBack = page.getByRole("button", { name: say("browser.handBack") });
      assert.equal(await handBack.count(), 0);
      await send(page, say, note);
      await shown(handBack, { timeout: STEP_MS });
      // The form waits on the agent again, so Review the form is no longer the main action.
      const review = ready.getByRole("button", { name: say("ready.review") });
      assert.equal(await review.evaluate((button) => button.matches(".bg-action")), false);
      await page.screenshot({ path: join(shots, "en-light-message.png") });
      await handBack.click();
      await shown(ready.nth(1), { timeout: STEP_MS });
      const fills = toldData(app.userData).slice(-2);
      assert.deepEqual(
        fills.map((data) => readNew(data).newMessages),
        [[], [note]],
      );
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
