// The message box of an application's Workspace (docs/T3_FEATURES.md §3), through the real app, in
// English and in Arabic: a message sent while a card waits starts nothing, shows in the feed and
// goes to the next turn, and a message sent once a turn is due starts it (PROGRESS, Questions 19).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  endings,
  firstTurnCalls,
  follows,
  JOB,
  runsShown,
  send,
  siteCard,
  stopNote,
  toldData,
} from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const CALLS = firstTurnCalls(FORM);
const MESSAGE = {
  en: "Lead with the map work at Lumen Atlas, please.",
  ar: "ابدأ بخبرتي في الخرائط في لومن أطلس من فضلك.",
};

const REPLY = {
  en: "I will lead with the map work once you choose a CV.",
  ar: "سأبدأ بخبرتك في الخرائط بعد أن تختار سيرتك الذاتية.",
};

const Told = Schema.Struct({
  link: Schema.String,
  refused: Schema.optionalKey(Schema.String),
  messages: Schema.Array(Schema.String),
  appLanguage: Schema.String,
});
const readData = Schema.decodeUnknownSync(Schema.fromJsonString(Told));

/** The link, the refused address, the messages and the app's language of each task the harness was given. */
const told = (userData: string) => toldData(userData).map((data) => readData(data));
const readNew = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ newMessages: Schema.Array(Schema.String) })),
);

/** Sends `text` from the Workspace's message box, and waits for the feed to show it. */
async function message(page: Page, say: Say, text: string): Promise<void> {
  await send(page, say, text);
  await shown(page.locator('[data-from="person"]').getByText(text, { exact: true }), {
    timeout: STEP_MS,
  });
}

/** Whether the person's message `text` comes after the first site card in the feed. */
const afterTheCard = (page: Page, text: string) =>
  page.evaluate((sent) => {
    const card = document.querySelector("article");
    const bubble = [...document.querySelectorAll('[data-from="person"]')].find((found) =>
      found.textContent.includes(sent),
    );
    if (card === null || bubble === undefined) return false;
    return (card.compareDocumentPosition(bubble) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  }, text);

/** The words that describe the message box, and whether they sit under the box. */
const noteOfTheBox = (page: Page) =>
  page.evaluate(() => {
    const field = document.querySelector("#composer");
    const note = document.getElementById(field?.getAttribute("aria-describedby") ?? "");
    const box = field?.closest("form");
    if (note === null || box === null || box === undefined) return undefined;
    const under = note.getBoundingClientRect().top >= box.getBoundingClientRect().bottom;
    return { words: note.textContent, under };
  });

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a line under the message box says where the words go, on a new application and on an open one`,
    LIMIT,
    async () => {
      const userData = freshFolder(`agent-messages-note-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(CALLS)}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      // An open application's box takes pictures, and its line says they go there too.
      const lines = [say("composer.toProvider"), say("composer.toProviderWithPictures")] as const;
      try {
        const { page } = app;
        await shown(page.getByText(lines[0], { exact: true }));
        assert.deepEqual(await noteOfTheBox(page), { words: lines[0], under: true });
        await send(page, say, LINK);
        await siteCard(page, say, FORM);
        await shown(page.getByText(lines[1], { exact: true }));
        assert.deepEqual(await noteOfTheBox(page), { words: lines[1], under: true });
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a message sent while the site card waits starts nothing, and the next turn reads it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`agent-messages-card-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(CALLS)}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
        const card = await siteCard(page, say, FORM);
        const sendButton = page.getByRole("button", { name: say("composer.send") });
        assert.equal(await sendButton.isDisabled(), true);
        await message(page, say, MESSAGE[language]);
        assert.equal(await afterTheCard(page, MESSAGE[language]), true);
        assert.equal((await runsShown(page)).length, 1);
        // "Not this site" starts the turn that looks again, which reads the message.
        await card.getByRole("button", { name: say("site.reject") }).click();
        await shown(page.getByText(say("site.refused"), { exact: true }), { timeout: STEP_MS });
        await siteCard(page, say, FORM);
        assert.deepEqual(told(userData), [
          { link: LINK, messages: [], appLanguage: language },
          // The turn that looks again reads the app's language as the others do (council of app-language).
          { link: LINK, refused: FORM, messages: [MESSAGE[language]], appLanguage: language },
        ]);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a quote of the Stop note followed by a Codex error leaves one manual stop`,
    LIMIT,
    async () => {
      const userData = freshFolder(`agent-messages-stop-error-${language}`);
      const calls = CALLS.slice(0, 1);
      const turns = [
        { calls, waits: true },
        { calls, failsWith: "Model at capacity." },
      ];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await page
          .getByRole("button", { name: say("composer.stop"), exact: true })
          .click({ timeout: STEP_MS });
        const stopped = stopNote(page, say);
        await shown(stopped, { timeout: STEP_MS });
        await message(page, say, `«${say("run.ended.byPerson")}»`);
        await shown(page.getByText(say("run.ended.codexError"), { exact: true }), {
          timeout: STEP_MS,
        });
        assert.deepEqual(await endings(page), ["ended: byPerson", "failed: codexError"]);
        assert.equal(await stopped.count(), 1);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a message sent once a turn is due starts it, and the turn reads it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`agent-messages-due-${language}`);
      // Every turn opens the job, then works until it is stopped.
      const turns = [{ calls: CALLS.slice(0, 1), waits: true }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
        await stop.click({ timeout: STEP_MS });
        await shown(stopNote(page, say), { timeout: STEP_MS });
        await message(page, say, MESSAGE[language]);
        await shown(stop, { timeout: STEP_MS });
        assert.equal((await runsShown(page)).length, 2);
        assert.deepEqual(told(userData), [
          { link: LINK, messages: [], appLanguage: language },
          { link: LINK, messages: [MESSAGE[language]], appLanguage: language },
        ]);
        await stop.click();
        await shown(stopNote(page, say).nth(1), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the agent's reply to a message shows below it, and the site card it asked again still waits`,
    LIMIT,
    async () => {
      const userData = freshFolder(`agent-messages-reply-${language}`);
      // The turn that looks again asks about the same site, then answers the message.
      const turns = [{ calls: CALLS }, { calls: CALLS, says: REPLY[language] }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        const card = await siteCard(page, say, FORM);
        await message(page, say, MESSAGE[language]);
        await card.getByRole("button", { name: say("site.reject") }).click();
        await shown(page.getByText(REPLY[language], { exact: true }), { timeout: STEP_MS });
        assert.equal(await follows(page, MESSAGE[language], REPLY[language]), true);
        // The site card still waits: its yes is taken, and the fit turn finds no CV to propose.
        const asked = page.locator("article").filter({ hasText: say("site.question") });
        await asked
          .last()
          .getByRole("button", { name: say("site.confirm") })
          .click();
        await shown(page.getByText(say("run.ended.noCv")), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );
}

// The person may use ApplyCalm in Arabic and apply in English (README), so the agent may answer in
// English: its words take the direction of their own language, as the person's do.
void test("in ar, the agent's words in English read left to right", LIMIT, async () => {
  const userData = freshFolder("agent-messages-direction");
  const turns = [{ calls: CALLS, says: REPLY.en }];
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(userData, { language: "ar", appearance: "light" });
  const say = messagesOf("ar");
  try {
    const { page } = app;
    await send(page, say, LINK);
    const reply = page.getByText(REPLY.en, { exact: true });
    await shown(reply, { timeout: STEP_MS });
    assert.equal(await reply.evaluate((element) => getComputedStyle(element).direction), "ltr");
  } finally {
    await app.close();
  }
});

void test(
  "in en, a message stays new until a turn that reads it ends well, and a later turn is not told it again",
  LIMIT,
  async () => {
    const userData = freshFolder("agent-messages-new");
    // Two turns open the job, then work until they are stopped; the turns after them end well.
    const stopped = { calls: CALLS.slice(0, 1), waits: true };
    const turns = [stopped, stopped, { calls: CALLS.slice(0, 1) }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await stop.click({ timeout: STEP_MS });
      await shown(stopNote(page, say), { timeout: STEP_MS });
      await message(page, say, MESSAGE.en);
      await stop.click({ timeout: STEP_MS });
      await shown(stopNote(page, say).nth(1), { timeout: STEP_MS });
      // A stopped turn gives no answer, so Try again's turn is told the message as new.
      await page
        .getByRole("button", { name: say("run.tryAgain") })
        .last()
        .click();
      await untilRuns(page, 3);
      const later = "Keep the cover note short, please.";
      await message(page, say, later);
      await untilRuns(page, 4);
      assert.deepEqual(
        toldData(userData).map((data) => readNew(data).newMessages),
        [[], [MESSAGE.en], [MESSAGE.en], [later]],
      );
    } finally {
      await app.close();
    }
  },
);

/** Reads the application the page shows until it holds `count` runs and the last one ended. */
async function untilRuns(page: Page, count: number): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const ended = async (): Promise<void> => {
    const runs = await runsShown(page);
    if (runs.length === count && runs.at(-1)?.state === "ended") return;
    if (Date.now() > deadline)
      throw new Error(`The application held no ${count} ended runs in time`);
    await ended();
  };
  await ended();
}

void test("the app never came to the front while the tests ran", neverInFront);
