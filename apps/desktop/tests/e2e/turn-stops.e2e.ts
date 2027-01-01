// A turn that a newer one stops, in the real app (gap review of 2026-12-13, finding 23). Two
// messages sent at once to one application start one turn, and the second stops nothing (council on
// #212). A turn reads the messages once it is at work, so one kept while it waited to start is in
// it (council on #215).
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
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
import {
  endings,
  firstTurnCalls,
  jobRow,
  send,
  stopNote,
  shownId,
  toldData,
  toldTasks,
} from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const OTHER = forms.pageUrl("greenhouse");
// Every turn opens its job, then works until something stops it.
const WAITS = { calls: firstTurnCalls(LINK).slice(0, 1), waits: true };
const TWO = ["Lead with the map work, please.", "And keep the cover note short."] as const;

/** The Stop of the turn at work in the application the page shows. */
const stopOf = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("composer.stop"), exact: true });

/** Sends `text` to application `application` as its message box does, whichever page shows. */
const sendTo = (page: Page, application: string, text: string) =>
  page.evaluate((message) => window.applycalm.sendJobMessage(message), { application, text });

const readNew = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ newMessages: Schema.Array(Schema.String) })),
);

/** Sends a second application from the sidebar's New application, and waits until its page shows. */
async function sendOther(page: Page, say: Say, first: string): Promise<void> {
  await page.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
  await shownWhen(page, () => location.hash.endsWith("workspace/new"));
  await send(page, say, OTHER);
  await shownWhen(
    page,
    ({ first: id }) =>
      !location.hash.endsWith(`workspace/${String(id)}`) && /workspace\/\d+$/.test(location.hash),
    { first },
  );
}

void test(
  "in en, two messages sent at once start one turn, which neither stops",
  LIMIT,
  async () => {
    const userData = freshFolder("turn-stops-two");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [WAITS] })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      await stopOf(page, say).click({ timeout: STEP_MS });
      await shown(stopNote(page, say), { timeout: STEP_MS });
      const sent = { application: shownId(page), texts: TWO };
      await page.evaluate(({ application, texts }) => {
        const each = texts.map((text) => window.applycalm.sendJobMessage({ application, text }));
        return Promise.all(each);
      }, sent);
      await until("the turn of the messages", () => toldTasks(userData).length === 2 || undefined);
      assert.deepEqual(await endings(page), ["ended: byPerson", "working"]);
      // One saved after that turn read its messages waits in line for the next turn.
      const heard = readNew(toldData(userData).at(-1) ?? "").newMessages;
      const view = await page.evaluate((id) => window.applycalm.getJob(id), sent.application);
      const waiting = view.messages.filter(({ queued }) => queued !== undefined);
      assert.deepEqual([...heard, ...waiting.map(({ text }) => text)], TWO);
      await stopOf(page, say).click({ timeout: STEP_MS });
      await shown(stopNote(page, say).nth(1), { timeout: STEP_MS });
      // A turn may start after the second Stop, as a message's turn waits for none at work; but no
      // turn of the application ends stopped by another.
      const ends = await endings(page);
      assert.deepEqual(
        ends.filter((end) => end !== "ended: byPerson" && end !== "working"),
        [],
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, a message kept while its turn waits for another application's turn to stop is in that turn",
  LIMIT,
  async () => {
    const userData = freshFolder("turn-stops-late");
    // The other application's turn says when its stop began, and ends once the test lets it.
    const asked = join(userData, "other-stop-asked");
    const ends = join(userData, "other-stops");
    const other = { ...WAITS, stopAsked: asked, stopsWhen: ends };
    const script = { turns: [WAITS, other, WAITS] };
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(script)}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      await stopOf(page, say).click({ timeout: STEP_MS });
      await shown(stopNote(page, say), { timeout: STEP_MS });
      const first = shownId(page);
      await sendOther(page, say, first);
      await shown(stopOf(page, say), { timeout: STEP_MS });
      await sendTo(page, first, TWO[0]);
      await stopOf(page, say).click();
      await until("stop of the other application's turn", () => existsSync(asked) || undefined);
      // The first message's turn waits for the other one to end, and the second message comes.
      await sendTo(page, first, TWO[1]);
      writeFileSync(ends, "");
      await until(
        "new turn of the first application",
        () => toldTasks(userData).length === 3 || undefined,
      );
      assert.deepEqual(readNew(toldData(userData).at(-1) ?? "").newMessages, TWO);
      await jobRow(page, first).click();
      await shown(stopOf(page, say), { timeout: STEP_MS });
      assert.deepEqual(await endings(page), ["ended: byPerson", "working"]);
      assert.equal(toldTasks(userData).length, 3);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
