// The buttons at the end of the message box's foot (docs/t3/composer.md §2), through the real app
// with the scripted stand-in for the agent, in English and in Arabic: Stop while the box is empty,
// Queue once something is written, a pressed Stop until its run ends, a button that turns while a
// message is on its way, and why Send is off. It keeps pictures in
// apps/desktop/dist/e2e/composer-buttons.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts composer-buttons
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { count } from "../../src/renderer/format.ts";
import { PATIENCE_MS } from "../../src/main/turn-ends.ts";
import { MESSAGE_MAX } from "../../src/shared/job.ts";
import { SENT_MAX } from "../../src/shared/sent-job.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openScreen,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  boxButtons,
  watchButton,
  watchedStates,
  watchedTimes,
  watchedName,
  watchName,
} from "./composer-buttons-steps.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, stopNote } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { drawnPng, holds, pick, png } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "composer-buttons",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const WORDS = {
  en: "Lead with the map work.",
  ar: "ابدأ بعمل الخرائط.",
};

const field = (page: Page, say: Say) => page.getByRole("textbox", { name: say("composer.label") });
/** The box's send, queue and Stop buttons, from the start of the foot to its end. */
const buttons = (page: Page, say: Say) =>
  page.evaluate(boxButtons, [
    say("composer.send"),
    say("composer.queue"),
    say("composer.stop"),
    say("composer.stopping"),
  ]);
/** The run's line while its turn stops. */
const heading = (page: Page, say: Say) =>
  page.locator("[data-part=run]").getByRole("button", { name: say("composer.stopping") });
/** A button at rest: its hover text is its name. */
const on = (name: string) => ({ name, off: false, says: name });

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Stop stands alone while the box is empty, Queue takes its place once words are written, and a pressed Stop reads "Stopping…" until its run ends`,
    LIMIT,
    async () => {
      const userData = freshFolder(`composer-buttons-stop-${language}`);
      const lands = join(userData, "stop-lands");
      const turns = [{ calls: firstTurnCalls(FORM).slice(0, 1), waits: true, stopsWhen: lands }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      const sends = say("composer.send");
      const queues = say("composer.queue");
      const stops = say("composer.stop");
      try {
        const { page } = app;
        await send(page, say, LINK);
        const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
        await shown(stop, { timeout: STEP_MS });
        assert.deepEqual(await buttons(page, say), [on(stops)]);
        await field(page, say).fill(WORDS[language]);
        await shown(page.getByRole("button", { name: say("composer.queue") }));
        assert.deepEqual(await buttons(page, say), [on(queues)]);
        await page.screenshot({ path: join(shots, `${language}-queue.png`) });
        await field(page, say).fill("");
        await stop.click({ timeout: STEP_MS });
        const stopping = { ...on(say("composer.stopping")), off: true };
        await shown(page.getByTitle(say("composer.stopping"), { exact: true }));
        await shown(heading(page, say));
        assert.deepEqual(await buttons(page, say), [stopping]);
        await page.screenshot({ path: join(shots, `${language}-stopping.png`) });
        // What is written meanwhile gets its button, and the pressed Stop keeps the foot's end.
        await field(page, say).fill(WORDS[language]);
        await shown(page.getByRole("button", { name: say("composer.queue") }));
        assert.deepEqual(await buttons(page, say), [on(queues), stopping]);
        await page.screenshot({ path: join(shots, `${language}-stopping-queue.png`) });
        assert.equal(await stopNote(page, say).count(), 0);
        writeFileSync(lands, "");
        await shown(stopNote(page, say), { timeout: STEP_MS });
        await shown(page.getByRole("button", { name: say("composer.send") }));
        assert.deepEqual(await buttons(page, say), [on(sends)]);
        await field(page, say).fill("");
        assert.deepEqual(await buttons(page, say), [{ ...on(sends), off: true }]);
      } finally {
        // A test that failed before its cue leaves no stop held.
        writeFileSync(lands, "");
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, an off Send says why in its hover text, an empty box gives no reason, and the button turns while a message with a picture is on its way`,
    LIMIT,
    async () => {
      const turns = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, FIT_TURN];
      const app = await appWith(`composer-buttons-why-${language}`, language, turns);
      const say = messagesOf(language);
      const sends = say("composer.send");
      const off = (says: string) => ({ name: sends, off: true, says });
      try {
        const { page } = app;
        await importCvs(page);
        await toFitCard(page, say, { link: LINK, form: FORM });
        assert.deepEqual(await buttons(page, say), [off(sends)]);
        await field(page, say).fill("a".repeat(MESSAGE_MAX + 1));
        const long = say("composer.off.long", { max: count(MESSAGE_MAX, language) });
        assert.deepEqual(await buttons(page, say), [off(long)]);
        await field(page, say).fill("a".repeat(MESSAGE_MAX));
        assert.deepEqual(await buttons(page, say), [on(sends)]);
        await field(page, say).fill("");
        await page.evaluate(watchButton, [sends]);
        await pick(page, [png("question.png", await drawnPng(page, "Why this job?"))]);
        await holds(page, say, 1);
        assert.deepEqual(await buttons(page, say), [off(say("composer.placeholderPictures"))]);
        await field(page, say).fill(WORDS[language]);
        assert.deepEqual(await buttons(page, say), [on(sends)]);
        await field(page, say).press("Enter");
        const bubbles = page.locator('[data-from="person"]');
        await shown(bubbles.getByText(WORDS[language], { exact: true }), { timeout: STEP_MS });
        await shown(page.getByTitle(sends, { exact: true }));
        const states = await page.evaluate(watchedStates);
        assert.ok(
          states.includes(`off | idle | still | ${say("composer.off.reading")}`),
          states.join("\n"),
        );
        assert.ok(
          states.includes(`off | busy | turning | ${say("composer.sending")}`),
          states.join("\n"),
        );
        assert.equal(states.at(-1), `off | idle | still | ${sends}`);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a drawn box, which sends nothing, keeps Stop whatever is written in it",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("composer-buttons-drawn"), {
      language: "en",
      appearance: "light",
    });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await openScreen(page, "workspace/kestrel/reading");
      await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }));
      await field(page, say).fill(WORDS.en);
      assert.deepEqual(await buttons(page, say), [on(say("composer.stop"))]);
    } finally {
      await app.close();
    }
  },
);

// The one test here that waits an agent's time to answer out, as nothing else moves the app's
// timer. force-stop.e2e.ts holds what the press does to the agent.
void test(
  "a pressed Stop whose agent has not answered after 9.5 seconds gives its place to Force stop, which is off until the run ends",
  LIMIT,
  async () => {
    const userData = freshFolder("composer-buttons-wait");
    const lands = join(userData, "stop-lands");
    const turns = [{ calls: firstTurnCalls(FORM).slice(0, 1), waits: true, stopsWhen: lands }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    // In dark, so the off Stop and the review of its page are seen in both appearances.
    const app = await startApp(userData, { language: "en", appearance: "dark" });
    const say = messagesOf("en");
    const stops = say("composer.stop");
    const [forceStop, forcing] = [say("composer.forceStop"), say("composer.forceStopping")];
    try {
      const { page } = app;
      await send(page, say, LINK);
      const stop = page.getByRole("button", { name: stops, exact: true });
      await shown(stop, { timeout: STEP_MS });
      await page.evaluate(watchButton, [stops, say("composer.stopping")]);
      await stop.click({ timeout: STEP_MS });
      await shown(page.getByTitle(say("composer.stopping"), { exact: true }));
      await page.screenshot({ path: join(shots, "en-dark-stopping.png") });
      const force = page.getByRole("button", { name: forceStop, exact: true });
      await shown(force, { timeout: STEP_MS });
      // Stop never came back in between, and its place changed hands in the app's own time.
      const states = await page.evaluate(watchedStates);
      const went = (await page.evaluate(watchedTimes)).at(-1) ?? 0;
      assert.equal(states.at(-1), `off | idle | still | ${say("composer.stopping")}`);
      const waited = (await page.evaluate(() => performance.now())) - went;
      assert.ok(waited >= PATIENCE_MS - 50, `Force stop came after ${waited} ms`);
      assert.deepEqual(await buttons(page, say), []);
      assert.equal(await heading(page, say).count(), 1, "The run no more says that it stops");
      assert.equal(await stopNote(page, say).count(), 0);
      await page.evaluate(watchName, forcing);
      await force.click({ timeout: STEP_MS });
      await shown(page.getByText(say("run.ended.forced"), { exact: true }), { timeout: STEP_MS });
      assert.equal(await page.evaluate(watchedName), "off");
    } finally {
      // A test that failed before its cue leaves no stop held.
      writeFileSync(lands, "");
      await app.close();
    }
  },
);

// Queue gives way to Stop where the pointer is, so the second press of a double press would end
// the run the person meant to write to.
void test(
  "a second press right after Queue, which lands where Stop now stands, stops nothing",
  LIMIT,
  async () => {
    const userData = freshFolder("composer-buttons-twice");
    const lands = join(userData, "stop-lands");
    const turns = [{ calls: firstTurnCalls(FORM).slice(0, 1), waits: true, stopsWhen: lands }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    const stops = say("composer.stop");
    try {
      const { page } = app;
      await send(page, say, LINK);
      const stop = page.getByRole("button", { name: stops, exact: true });
      await shown(stop, { timeout: STEP_MS });
      await field(page, say).fill(WORDS.en);
      const queue = page.getByRole("button", { name: say("composer.queue") });
      await shown(queue);
      await queue.dblclick();
      // A Stop that took the press would be off at once, and its stop is held.
      await shown(stop);
      assert.deepEqual(await buttons(page, say), [on(stops)]);
      assert.equal(await field(page, say).inputValue(), "");
      // A press of its own is taken.
      await stop.click();
      await shown(page.getByTitle(say("composer.stopping"), { exact: true }));
      writeFileSync(lands, "");
      await shown(stopNote(page, say), { timeout: STEP_MS });
    } finally {
      // A test that failed before its cue leaves no stop held.
      writeFileSync(lands, "");
      await app.close();
    }
  },
);

void test(
  "the focus on a Stop that goes off as its run is stopped from elsewhere goes on in the message box",
  LIMIT,
  async () => {
    const userData = freshFolder("composer-buttons-focus");
    const lands = join(userData, "stop-lands");
    const turns = [{ calls: firstTurnCalls(FORM).slice(0, 1), waits: true, stopsWhen: lands }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await shown(stop, { timeout: STEP_MS });
      await stop.focus();
      // Stopped from elsewhere, as a phone does, so no press of this Stop moved the focus.
      const stopped = page.evaluate((id) => window.applycalm.stopJob(id), shownId(page));
      await shown(heading(page, say));
      await shown(page.getByTitle(say("composer.stopping"), { exact: true }));
      assert.equal(await page.evaluate(() => document.activeElement?.id), "composer");
      writeFileSync(lands, "");
      await stopped;
      await shown(stopNote(page, say), { timeout: STEP_MS });
      assert.equal(await page.evaluate(() => document.activeElement?.id), "composer");
    } finally {
      // A test that failed before its cue leaves no stop held.
      writeFileSync(lands, "");
      await app.close();
    }
  },
);

void test(
  "the app quits while a pressed Stop still waits for its run, which a test holds without a cue",
  LIMIT,
  async () => {
    const userData = freshFolder("composer-buttons-quit");
    const lands = join(userData, "stop-never-lands");
    const turns = [{ calls: firstTurnCalls(FORM).slice(0, 1), waits: true, stopsWhen: lands }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await shown(stop, { timeout: STEP_MS });
      await stop.click({ timeout: STEP_MS });
      await shown(page.getByTitle(say("composer.stopping"), { exact: true }));
    } finally {
      // Closing fails the test when the app is still running 10 seconds after it was told to quit.
      await app.close();
    }
  },
);

void test(
  "the box of a new application says why its button is off for a message past its limit",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("composer-buttons-new"), {
      language: "en",
      appearance: "light",
    });
    const say = messagesOf("en");
    const sends = say("composer.send");
    try {
      const { page } = app;
      await shown(field(page, say), { timeout: STEP_MS });
      assert.deepEqual(await buttons(page, say), [{ name: sends, off: true, says: sends }]);
      await field(page, say).fill("a".repeat(SENT_MAX + 1));
      const long = say("composer.off.long", { max: count(SENT_MAX, "en") });
      assert.deepEqual(await buttons(page, say), [{ name: sends, off: true, says: long }]);
      // The box sends its words without the spaces around them, so those count for nothing.
      await field(page, say).fill(`${"a b ".repeat(SENT_MAX / 4)}   `);
      assert.deepEqual(await buttons(page, say), [on(sends)]);
      await field(page, say).fill(LINK);
      assert.deepEqual(await buttons(page, say), [on(sends)]);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
