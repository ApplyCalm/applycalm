// Comments on the CV changes card (docs/T3_FEATURES.md §6): the person comments on a change and
// sends it, the thread keeps their words, and the agent's next changes take the place of the ones
// they read. A turn they stop loses none of those.
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  importCvs,
  importTurn,
  LUMEN,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { applicationFolder, assertInOrder, readBack } from "./read-back.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// The card at each step, kept in apps/desktop/dist/e2e/cv-comments for the owner.
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "cv-comments",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };
const WORDS = {
  en: {
    summary: "Frontend engineer who builds the map renderers couriers read every day at work.",
    line: "Built the WebGL map renderer couriers read in 12 cities.",
    comment: "Shorter, and leave out the last words",
    revised: "Frontend engineer who builds map renderers.",
  },
  ar: {
    summary: "مهندسة واجهات تبني محركات الخرائط التي يقرؤها السعاة كل يوم في عملهم.",
    line: "بنيت محرك خرائط بتقنية WebGL يقرؤه السعاة في 12 مدينة.",
    comment: "أقصر، واحذف الكلمات الأخيرة",
    revised: "مهندسة واجهات تبني محركات الخرائط.",
  },
};
const proposing = (summary: string, line?: string) => ({
  calls: [
    {
      name: "ac_resume_propose_diff",
      arguments: {
        patches: [
          { kind: "replace_summary", text: summary, cites: [1] },
          ...(line === undefined
            ? []
            : [{ kind: "rewrite_bullet", entry: 1, bullet: 0, text: line, cites: [1] }]),
        ],
      },
    },
  ],
});
const turnsIn = (language: "en" | "ar") => [
  importTurn(language),
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  proposing(WORDS[language].summary, WORDS[language].line),
  // The turn that reads the comments works until the person stops it, and Try again runs the next.
  { calls: [], waits: true },
  proposing(WORDS[language].revised),
  { calls: [] },
];

/** The CV changes card, the innermost section with its heading. */
const cardOf = (page: Page, say: Say) =>
  page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: say("cv.title") }) })
    .last();

/** The change of `card` whose line holds `text`. */
const changeOf = (card: Locator, text: string) => card.locator("li").filter({ hasText: text });

const isMain = (button: Locator) => button.evaluate((found) => found.matches(".bg-accent"));

/** Comments on the summary with the keyboard, after a box opened and closed with Escape. */
async function writeComment(page: Page, say: Say, language: "en" | "ar") {
  const { summary, comment } = WORDS[language];
  const change = changeOf(cardOf(page, say), summary);
  const open = change.getByRole("button", { name: say("cv.comment"), exact: true });
  const box = change.getByRole("textbox", { name: say("cv.commentLabel") });
  await open.click();
  await shown(box);
  await box.press("Escape");
  await shown(box, { state: "detached" });
  assert.equal(await open.evaluate((button) => button === document.activeElement), true);
  await open.press("Enter");
  // The box takes the focus, so the person types at once.
  await page.keyboard.type(comment);
  assert.equal(await box.inputValue(), comment);
  await attachmentShot(page, join(shots, `box-${language}.png`));
  await box.press("ControlOrMeta+Enter");
  await shown(change.locator("[data-comment]").getByText(comment, { exact: true }));
}

/** What an approval pressed just as the comments went answers, while the agent works on them. */
const approvedLate = (page: Page) =>
  page.evaluate(async () => {
    const [application] = await window.applycalm.listApplications();
    if (application === undefined) throw new Error("No application is listed.");
    const { tailored } = await window.applycalm.getJob(application.id);
    if (tailored?.revision === undefined) throw new Error("No CV waits.");
    const { revision } = tailored;
    return window.applycalm.approveCv({ application: application.id, kept: [0], revision });
  });

/** Sends the comment, and waits until the card says that the agent works on it. */
async function sendComment(page: Page, say: Say, language: "en" | "ar") {
  const card = cardOf(page, say);
  const send = card.getByRole("button", { name: say("cv.sendComments") });
  const approve = card.getByRole("button", { name: say("workspace.approveCv") });
  assert.deepEqual([await isMain(send), await isMain(approve)], [true, false]);
  await attachmentShot(page, join(shots, `written-${language}.png`));
  await send.click();
  await shown(card.getByText(say("cv.revising"), { exact: true }), { timeout: STEP_MS });
  assert.equal(await approve.count(), 0);
  assert.equal(await card.getByRole("switch").count(), 0);
  await attachmentShot(page, join(shots, `revising-${language}.png`));
  assert.equal(await approvedLate(page), false);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a comment on a change goes into the thread and the agent's new changes replace the ones before`,
    LIMIT,
    async () => {
      const appearance = language === "en" ? "light" : "dark";
      const app = await appWith(`cv-comments-${language}`, language, turnsIn(language), appearance);
      const say = messagesOf(language);
      const { summary, line, comment, revised } = WORDS[language];
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 1000 });
        await importCvs(page);
        const fit = await toFitCard(page, say, PAGES);
        await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
        const card = cardOf(page, say);
        await shown(card.getByText(summary), { timeout: STEP_MS });
        await changeOf(card, line).getByRole("switch").click();
        await writeComment(page, say, language);
        await sendComment(page, say, language);
        const feed = page.locator("[data-part=feed]");
        const sent = feed.getByText(`> ${summary}\n${comment}`, { exact: true });
        await shown(sent);
        // The comment starts its own line under the line it is about.
        assert.equal(await sent.innerText(), `> ${summary}\n${comment}`);

        // Stopped, the changes the person read wait on them again, the dropped one still dropped.
        await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
        const approve = card.getByRole("button", { name: say("workspace.approveCv") });
        await shown(approve, { timeout: STEP_MS });
        assert.equal(await isMain(approve), true);
        const status = page.locator("[data-part=status]").getByText(say("status.needsYou"));
        await shown(status, { timeout: STEP_MS });
        assert.equal(await changeOf(card, line).getByRole("switch").isChecked(), false);
        assert.equal(await card.locator("[data-comment]").count(), 0);
        await attachmentShot(page, join(shots, `stopped-${language}.png`));

        await page
          .getByRole("button", { name: say("run.tryAgain") })
          .first()
          .click();
        await shown(cardOf(page, say).getByText(revised), { timeout: STEP_MS });
        const task = toldData(app.userData).at(-1) ?? "";
        assert.ok(task.includes(`"comment":${JSON.stringify(comment)}`));
        assert.ok(task.includes('"turnedOff":true'));
        // One card holds the changes, and the switches start over on the new ones.
        assert.equal(await page.getByRole("heading", { name: say("cv.title") }).count(), 1);
        assert.equal(await card.getByRole("switch").count(), 1);
        assert.equal(await card.getByRole("switch").isChecked(), true);
        await approve.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `revised-${language}.png`));
        await approve.click();
        await shown(card.getByText(say("cv.kept"), { exact: true }), { timeout: STEP_MS });
        const text = await readBack(applicationFolder(app.userData), language);
        assertInOrder(text, ["Rana Example", revised, LUMEN[language].line]);
        assert.equal(text.includes(line), false);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
