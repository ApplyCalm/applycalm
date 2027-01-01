// Files and pictures in the answer to a question card (docs/t3/composer.md): the person attaches
// them to the card, they are kept with the answer, and the next fill turn reads them. A test makes
// the paste and the drop, and no test opens the system's file chooser.
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { toldAfterSite } from "@applycalm/core/attachments";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { toldData } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import type { Say } from "./messages.ts";
import { drawnPng, feedPictures, png, type Sent } from "./picture-steps.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/question-files");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const fixtures = join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures");
const pdf = (name: string, fixture: string): Sent => ({
  name,
  type: "application/pdf",
  bytes: [...readFileSync(join(fixtures, fixture))],
});
const NOTES = pdf("garden-notes.pdf", "cv.pdf");
const LOCKED = pdf("certificate.pdf", "locked.pdf");
// The password of a made-up fixture (AGENTS.md, rule 8).
const PASSWORD = "orchard lane";
const PLAN = "garden-plan.png";

const cardOf = (page: Page) => page.locator("article").filter({ hasText: WHY });
const sendOf = (page: Page, say: Say) =>
  cardOf(page).getByRole("button", { name: say("question.send") });

/** Picks `files` in the chooser of the card's paperclip, with no chooser opened. */
const attach = (page: Page, files: readonly Sent[]) =>
  cardOf(page)
    .locator("[data-part=attach-input]")
    .setInputFiles(
      files.map(({ name, type, bytes }) => ({ name, mimeType: type, buffer: Buffer.from(bytes) })),
    );

/** Drops `file` on the card. */
const dropOn = (page: Page, file: Sent) =>
  cardOf(page)
    .locator("[data-part=answer]")
    .evaluate((form, sent) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(sent.bytes)], sent.name, { type: sent.type }));
      const once = { bubbles: true, cancelable: true, dataTransfer: data };
      form.dispatchEvent(new DragEvent("dragover", once));
      form.dispatchEvent(new DragEvent("drop", once));
    }, file);

/**
 * Sends the answer, and in the same task, before the app can answer, tries to take `name` out and
 * to drop another file. It gives what the card shows by then.
 */
const whileSending = (page: Page, say: Say, name: string) =>
  cardOf(page)
    .locator("[data-part=answer]")
    .evaluate(
      async (form, remove) => {
        const named = (label: string) =>
          [...form.querySelectorAll("button")].find((button) => button.ariaLabel === label);
        form.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
        // React draws the press in a microtask, and the answer comes in a later task.
        await Promise.resolve();
        const data = new DataTransfer();
        data.items.add(new File(["Bulbs"], "late.pdf", { type: "application/pdf" }));
        const once = { bubbles: true, cancelable: true, dataTransfer: data };
        form.dispatchEvent(new DragEvent("dragover", once));
        form.dispatchEvent(new DragEvent("drop", once));
        named(remove)?.click();
        await Promise.resolve();
        const on = [...form.querySelectorAll("button, textarea, input, [role=checkbox]")].filter(
          (control) => !control.matches(":disabled, [aria-disabled=true], [aria-hidden=true]"),
        );
        return {
          on: on.map((control) => control.ariaLabel ?? control.outerHTML),
          files: [...form.querySelectorAll("li")].map((row) => row.textContent),
          waiting: form.querySelector("[data-part=cancel-waiting]") !== null,
          button: form.querySelector("button[type=submit]")?.textContent,
        };
      },
      say("composer.removePicture", { name }),
    );

/** How far a file's name stands from the icon before it, whichever way the page runs. */
const nameGap = (row: Locator) =>
  row.evaluate((button) => {
    const icon = button.querySelector("svg")?.getBoundingClientRect();
    const words = new Range();
    words.selectNodeContents(button.querySelector("span[title]") ?? button);
    const name = words.getBoundingClientRect();
    if (icon === undefined) throw new Error("The row has no icon");
    return Math.max(name.left - icon.right, icon.left - name.right);
  });

/** The app at a question card that waits, whose next turn types the answer. */
async function atQuestion(name: string, language: "en" | "ar", look: "light" | "dark" = "light") {
  const turns = turnsIn(language, FORM, [ASK_TURN, ANSWERED_TURN]);
  const app = await appWith(`question-files-${name}`, language, turns, look);
  const say = messagesOf(language);
  try {
    await toFill(app.page, say, FORM, "question");
    await untilEnded(app.page, "ended");
    await shown(cardOf(app.page));
    return { app, page: app.page, say };
  } catch (error) {
    await app.close();
    throw error;
  }
}

for (const [language, look] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language} and ${look}, files attached to an answer are kept with it and the next turn reads them`,
    LIMIT,
    async () => {
      const label = `${language}-${look}`;
      const { app, page, say } = await atQuestion(label, language, look);
      try {
        const card = cardOf(page);
        await attach(page, [png(PLAN, await drawnPng(page, "Garden plan"))]);
        await shown(card.getByRole("img", { name: PLAN }), { timeout: STEP_MS });
        await dropOn(page, NOTES);
        const open = say("composer.previewPicture", { name: NOTES.name });
        await shown(card.getByRole("button", { name: open }), { timeout: STEP_MS });
        const row = card.getByRole("button", { name: open });
        assert.ok((await nameGap(row)) <= 16, "The name must stand by its icon");
        // The message box keeps files of its own.
        const composer = page.locator("form").filter({ has: page.locator("#composer") });
        assert.equal(await composer.locator("..").getByText(NOTES.name).count(), 0);
        const field = card.getByRole("textbox");
        await field.fill("");
        await shown(card.getByText(say("composer.placeholderPictures")));
        assert.equal(await sendOf(page, say).isDisabled(), true);
        await field.fill(ANSWER);
        await shown(card.getByText(say("composer.toProviderWithPictures"), { exact: true }));
        await sendOf(page, say).scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `${label}-draft.png`));
        await setPageSize(page, { width: 960, height: 640 });
        await sendOf(page, say).scrollIntoViewIfNeeded();
        await shown(sendOf(page, say));
        await attachmentShot(page, join(shots, `${label}-draft-small.png`));
        await setPageSize(page, { width: 1280, height: 768 });
        await sendOf(page, say).click();
        const files = card.locator("[data-part=answer-files]");
        await shown(files, { timeout: STEP_MS });
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await shown(ready, { timeout: STEP_MS });
        await untilEnded(page, "ended");
        assert.deepEqual(await feedPictures(page), [[{ name: PLAN, drawn: true }]]);
        const sent = say("feed.previewDocument", { name: NOTES.name });
        await shown(files.getByRole("button", { name: sent }));
        await files.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `${label}-answered.png`));
        const told = toldData(app.userData).at(-1) ?? "";
        // The names alone reach the turn with the answer, so the words of the PDF show that it did.
        for (const part of [NOTES.name, PLAN, "Wrote the help pages for the billing page."])
          assert.ok(told.includes(part), `The turn missed ${part}`);
        const applications = join(app.userData, "workspace", "applications");
        const [dir = ""] = readdirSync(applications);
        assert.deepEqual(
          JSON.parse(readFileSync(join(applications, dir, "answers.json"), "utf8")),
          [{ question: WHY, answer: ANSWER }],
        );
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a locked PDF in an answer holds Send until its password opens it, and the focus goes back to the card",
  LIMIT,
  async () => {
    const { app, page, say } = await atQuestion("locked", "en");
    try {
      const card = cardOf(page);
      await card.getByRole("textbox").fill(ANSWER);
      await attach(page, [LOCKED]);
      const unlock = card.getByRole("button", {
        name: say("composer.unlockNamed", { name: LOCKED.name }),
      });
      await shown(unlock, { timeout: STEP_MS });
      assert.equal(await sendOf(page, say).isDisabled(), true);
      assert.equal(await sendOf(page, say).getAttribute("title"), say("composer.off.locked"));
      await unlock.scrollIntoViewIfNeeded();
      await attachmentShot(page, join(shots, "en-locked.png"));
      await unlock.click();
      const dialog = page.getByRole("dialog", { name: LOCKED.name });
      await dialog.getByLabel(say("composer.filePassword")).fill(PASSWORD);
      await dialog.getByRole("button", { name: say("composer.unlock") }).click();
      await shown(dialog, { state: "detached", timeout: STEP_MS });
      await shownWhen(
        page,
        () => document.activeElement?.closest("[data-part=answer]") !== null,
        undefined,
        { timeout: STEP_MS },
      );
      await sendOf(page, say).click();
      await shown(card.locator("[data-part=answer-files]"), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      const told = toldData(app.userData).at(-1) ?? "";
      assert.ok(told.includes(LOCKED.name));
      assert.ok(!told.includes(PASSWORD));
    } finally {
      await app.close();
    }
  },
);

void test(
  "files the app refuses stay on the card with the reason, and removing them lets the answer go",
  LIMIT,
  async () => {
    const { app, page, say } = await atQuestion("refused", "en");
    try {
      const card = cardOf(page);
      await card.getByRole("textbox").fill(ANSWER);
      // A scan has no text to read, which only the main process finds.
      await attach(page, [pdf("scan.pdf", "blank.pdf")]);
      const remove = card.getByRole("button", {
        name: say("composer.removePicture", { name: "scan.pdf" }),
      });
      await shown(remove, { timeout: STEP_MS });
      const sending = await whileSending(page, say, "scan.pdf");
      assert.deepEqual(sending.on, []);
      assert.equal(sending.files.length, 1);
      assert.equal(sending.waiting, false);
      assert.equal(sending.button, say("question.sending"));
      await shown(card.locator("[data-part=attach-refused]:not(:empty)"), { timeout: STEP_MS });
      await shown(remove);
      assert.equal(await sendOf(page, say).isEnabled(), true);
      assert.equal(await card.getByRole("textbox").isEnabled(), true);
      assert.equal(await card.getByRole("checkbox").isEnabled(), true);
      assert.equal(await card.getByText("late.pdf").count(), 0);
      assert.equal(await card.getByRole("textbox").inputValue(), ANSWER);
      await card.scrollIntoViewIfNeeded();
      await attachmentShot(page, join(shots, "en-refused.png"));
      await remove.click();
      assert.ok(
        await card.getByRole("textbox").evaluate((field) => field === document.activeElement),
      );
      await sendOf(page, say).click();
      await shown(card.getByText(say("question.sentAt", { time: "" }).trim()), {
        timeout: STEP_MS,
      });
      assert.equal(await card.locator("[data-part=answer-files]").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a quit right after Send answer keeps the answer with its file first",
  LIMIT,
  async () => {
    const { app, page, say } = await atQuestion("quit", "en");
    try {
      const card = cardOf(page);
      await card.getByRole("textbox").fill(ANSWER);
      await attach(page, [NOTES]);
      const open = say("composer.previewPicture", { name: NOTES.name });
      await shown(card.getByRole("button", { name: open }), { timeout: STEP_MS });
      // The page sends and closes its window in one task, so the quit comes before the PDF is read.
      await sendOf(page, say).evaluate((button: HTMLElement) => {
        setTimeout(() => {
          button.click();
          window.close();
        }, 0);
      });
      await app.quits();
    } finally {
      await app.close();
    }
    const workspace = join(app.userData, "workspace");
    const applications = join(workspace, "applications");
    const [dir = ""] = readdirSync(applications);
    assert.deepEqual(JSON.parse(readFileSync(join(applications, dir, "answers.json"), "utf8")), [
      { question: WHY, answer: ANSWER },
    ]);
    // What the next turn reads of it.
    const reading = toldAfterSite(workspace, 1).pipe(Effect.provide(storageLayer(workspace)));
    const { documents = [] } = await Effect.runPromise(reading);
    assert.deepEqual(
      documents.map(({ name }) => name),
      [NOTES.name],
    );
    assert.match(documents[0]?.text ?? "", /Wrote the help pages for the billing page\./);
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
