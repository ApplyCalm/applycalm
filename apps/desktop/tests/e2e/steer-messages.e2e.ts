// A message sent into the turn at work (docs/T3_FEATURES.md §3), through the real app with the
// scripted stand-in for the agent, in English and in Arabic: the button that sends it now, the one
// that queues it, Send now on a queued message, and a turn that ends before its agent has the
// message. It keeps pictures in apps/desktop/dist/e2e/steer-messages.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts steer-messages
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, siteCard, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { longWords, swapWords } from "./pseudo-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "steer-messages");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const WORDS = {
  en: {
    now: "Lead with the map work.",
    waits: "I can start in March.",
    later: "Keep the letter short.",
  },
  ar: {
    now: "ابدأ بعمل الخرائط.",
    waits: "أستطيع البدء في مارس.",
    later: "اجعل الرسالة قصيرة.",
  },
} as const;

/** One more message, sent with the shortcut's key and a press on the button. */
const LATEST = { en: "Mention the harbour survey.", ar: "اذكر مسح الميناء." } as const;

const Told = Schema.Struct({ newMessages: Schema.Array(Schema.String) });
const readData = Schema.decodeUnknownSync(Schema.fromJsonString(Told));
/** The new messages of each turn's task and of each word sent into a turn, the first first. */
const told = (userData: string) => toldData(userData).map((data) => readData(data).newMessages);

const box = (page: Page) => page.locator("#composer");
/** The message box's button, as the queued messages have one of the same name. */
const button = (page: Page, name: string) =>
  page
    .locator("form")
    .filter({ has: box(page) })
    .getByRole("button", { name, exact: true });
/** The feed's entry of the message `text`. */
const entry = (page: Page, text: string) =>
  page
    .locator("[data-part=feed] li")
    .filter({ has: page.locator('[data-from="person"]').getByText(text, { exact: true }) });
/** Waits until the message `text` stands over the mark `mark`. */
const marked = (page: Page, text: string, mark: string) =>
  shown(entry(page, text).getByText(mark, { exact: true }), { timeout: STEP_MS });

/** An app whose first turn takes words, reads them once `read` is made and ends once `end` is. */
async function working(name: string, look: Parameters<typeof startApp>[1]) {
  const userData = freshFolder(name);
  const cues = freshFolder(`${name}-cues`);
  const [read, end] = [join(cues, "read"), join(cues, "end")];
  const first = { calls: firstTurnCalls(FORM), readsWhen: read, endsWhen: end };
  const turns = [first, { calls: firstTurnCalls(FORM) }];
  writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
  const app = await startApp(userData, look);
  return { app, userData, read: () => writeFileSync(read, ""), end: () => writeFileSync(end, "") };
}

/** Refuses the site the first turn asked about, so the next turn reads what is queued. */
async function nextTurn(page: Page, say: Say): Promise<void> {
  const card = await siteCard(page, say, FORM);
  await card.getByRole("button", { name: say("site.reject") }).click();
  await shown(page.getByText(say("site.refused"), { exact: true }), { timeout: STEP_MS });
  await shown(page.locator("[data-part=queued]"), { state: "detached", timeout: STEP_MS });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  const at = `${language}-${appearance}`;
  const words = WORDS[language];
  const say = messagesOf(language);

  void test(
    `in ${at}, a message goes into the turn at work or waits for the next one, as the person chooses`,
    LIMIT,
    async () => {
      const { app, userData, read, end } = await working(`steer-messages-${at}`, {
        language,
        appearance,
      });
      try {
        const { page } = app;
        await send(page, say, LINK);
        await box(page).fill(words.waits);
        const now = button(page, say("composer.steer"));
        await shown(now, { timeout: STEP_MS });
        assert.match((await now.getAttribute("title")) ?? "", /Enter/);
        // With the shortcut's key, the same button queues.
        await now.click({ modifiers: ["ControlOrMeta"] });
        await marked(page, words.waits, say("feed.notSent"));
        await box(page).fill(words.later);
        await box(page).press("ControlOrMeta+Enter");
        await marked(page, words.later, say("feed.notSent"));
        await box(page).fill(words.now);
        await shown(now);
        await page.screenshot({ path: join(shots, `${at}-choice.png`) });
        await now.click();
        await marked(page, words.now, say("feed.steering"));
        // Nothing changes a message that is on its way, and the one button left copies its words.
        const left = entry(page, words.now).getByRole("button");
        assert.equal(await left.count(), 1);
        await shown(left.and(page.getByRole("button", { name: say("feed.copyMessage") })), {
          state: "attached",
        });
        await page.screenshot({ path: join(shots, `${at}-waiting.png`) });
        read();
        await marked(page, words.now, say("feed.steered"));
        await entry(page, words.waits)
          .getByRole("button", { name: say("feed.steerQueued") })
          .click();
        await marked(page, words.waits, say("feed.steered"));
        await marked(page, words.later, say("feed.notSent"));
        await page.screenshot({ path: join(shots, `${at}-read.png`) });
        assert.deepEqual(told(userData), [[], [words.now], [words.waits]]);
        end();
        // With no turn to send it into, the message waits for the next one.
        await marked(page, words.later, say("feed.unread"));
        await nextTurn(page, say);
        await siteCard(page, say, FORM);
        assert.deepEqual(told(userData).slice(3), [[words.later]]);
        await marked(page, words.now, say("feed.steered"));
      } finally {
        await app.close();
      }
    },
  );
}

/** The height of the queued row, then of each of its buttons, and whether any cuts its words off. */
const rowFacts = (page: Page) =>
  page.locator("[data-part=queued], [data-part=queued] button").evaluateAll((parts) => ({
    heights: parts.map((part) => part.getBoundingClientRect().height),
    cut: parts.some(
      (part) =>
        part.scrollWidth > part.clientWidth + 1 || part.scrollHeight > part.clientHeight + 1,
    ),
  }));

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the row under a waiting message stays on one line in the narrowest pane, and Send now does with longer words`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const look = { language, appearance: "light" } as const;
      const { app } = await working(`steer-messages-narrow-${language}`, look);
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await send(page, say, LINK);
        await box(page).fill(WORDS[language].waits);
        await shown(button(page, say("composer.steer")), { timeout: STEP_MS });
        await box(page).press("ControlOrMeta+Enter");
        await marked(page, WORDS[language].waits, say("feed.notSent"));
        assert.deepEqual(await rowFacts(page), { heights: [32, 32, 32, 32], cut: false });
        await attachmentShot(page, join(shots, `${language}-narrow.png`));
        const file = new URL(`../../locales/${language}/app.json`, import.meta.url);
        await swapWords(page, longWords(JSON.parse(readFileSync(file, "utf8"))));
        const long = await rowFacts(page);
        assert.deepEqual([long.heights.slice(1), long.cut], [[32, 32, 32], false]);
        await attachmentShot(page, join(shots, `${language}-narrow-long.png`));
        const pane = await page.locator("[data-part=agent]").boundingBox();
        assert.equal(pane?.width, 360);
      } finally {
        await app.close();
      }
    },
  );

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, a message waits by itself once Settings says so, and goes now when asked`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const words = WORDS[language];
      const look = { language, appearance } as const;
      const { app, userData, read } = await working(`steer-messages-waits-${language}`, look);
      try {
        const { page } = app;
        const keys = (name: string) => page.getByRole("heading", { name, exact: true });
        await openScreen(page, "settings/shortcuts");
        await shown(keys(say("settings.shortcuts.queue")));
        await openScreen(page, "settings/general");
        const row = page.getByRole("radiogroup", { name: say("settings.whileWorking.label") });
        await row.getByRole("radio", { name: say("settings.whileWorking.queue") }).click();
        await shown(
          row
            .locator("[aria-checked=true]")
            .and(page.getByRole("radio", { name: say("settings.whileWorking.queue") })),
        );
        await row.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `${language}-setting.png`));
        await openScreen(page, "settings/shortcuts");
        await shown(keys(say("settings.shortcuts.sendNow")));
        assert.equal(await keys(say("settings.shortcuts.queue")).count(), 0);
        await page.goto("applycalm://app/index.html?reload=1#workspace/new");
        await send(page, say, LINK);
        await box(page).fill(words.waits);
        const waits = button(page, say("composer.queue"));
        // The button names both ways once the turn takes words.
        await shown(waits.and(page.locator('[title*="Enter"]')), { timeout: STEP_MS });
        await attachmentShot(page, join(shots, `${language}-waits.png`));
        await box(page).press("Enter");
        await marked(page, words.waits, say("feed.notSent"));
        await box(page).fill(words.later);
        await waits.click();
        await marked(page, words.later, say("feed.notSent"));
        await box(page).fill(words.now);
        await box(page).press("ControlOrMeta+Enter");
        await marked(page, words.now, say("feed.steering"));
        read();
        await marked(page, words.now, say("feed.steered"));
        await box(page).fill(LATEST[language]);
        await waits.click({ modifiers: ["ControlOrMeta"] });
        await marked(page, LATEST[language], say("feed.steered"));
        assert.deepEqual(told(userData), [[], [words.now], [LATEST[language]]]);
        await marked(page, words.waits, say("feed.notSent"));
      } finally {
        await app.close();
      }
    },
  );

void test("where Cmd or Ctrl with Enter sends, Shift with them queues", LIMIT, async () => {
  const say = messagesOf("en");
  const words = WORDS.en;
  const look = { language: "en", appearance: "light", sendKey: "modEnterForLines" } as const;
  const { app, userData, read } = await working("steer-messages-keys", look);
  try {
    const { page } = app;
    await send(page, say, LINK);
    const now = button(page, say("composer.steer"));
    const names = async () => (await now.getAttribute("title")) ?? "";
    await box(page).fill(words.waits);
    await shown(now, { timeout: STEP_MS });
    assert.doesNotMatch(await names(), /⇧|Shift/u);
    // Shift with Enter alone still writes a line, and from the second line on Enter does too.
    await box(page).press("Shift+Enter");
    await box(page).pressSequentially(words.later);
    const lines = `${words.waits}\n${words.later}`;
    assert.equal(await box(page).inputValue(), lines);
    assert.match(await names(), /⇧|Shift/u);
    await box(page).press("ControlOrMeta+Shift+Enter");
    await marked(page, lines, say("feed.notSent"));
    assert.equal(await box(page).inputValue(), "");
    const both = `${words.now}\n${words.later}`;
    await box(page).fill(both);
    await box(page).press("ControlOrMeta+Enter");
    await marked(page, both, say("feed.steering"));
    read();
    await marked(page, both, say("feed.steered"));
    assert.deepEqual(told(userData), [[], [both]]);
  } finally {
    await app.close();
  }
});

void test(
  "where Cmd or Ctrl with Enter sends, Shift with them queues when the turn takes no words",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const lines = `${WORDS.en.waits}\n${WORDS.en.later}`;
    const userData = freshFolder("steer-messages-none");
    const end = join(freshFolder("steer-messages-none-cues"), "end");
    const turns = [{ calls: firstTurnCalls(FORM), endsWhen: end }];
    writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
    const look = { language: "en", appearance: "light", sendKey: "modEnterForLines" } as const;
    const app = await startApp(userData, look);
    try {
      const { page } = app;
      await send(page, say, LINK);
      await box(page).fill(lines);
      await shown(button(page, say("composer.queue")), { timeout: STEP_MS });
      await box(page).press("ControlOrMeta+Shift+Enter");
      await marked(page, lines, say("feed.unread"));
      assert.equal(await box(page).inputValue(), "");
    } finally {
      await app.close();
    }
  },
);

void test(
  "a message sent as the turn ends stays queued, and the next turn is told it once",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const words = WORDS.en;
    const { app, userData, end } = await working("steer-messages-late", {
      language: "en",
      appearance: "light",
    });
    try {
      const { page } = app;
      await send(page, say, LINK);
      await box(page).fill(words.now);
      const now = button(page, say("composer.steer"));
      await shown(now, { timeout: STEP_MS });
      await box(page).press("Enter");
      await marked(page, words.now, say("feed.steering"));
      end();
      await marked(page, words.now, say("feed.unread"));
      assert.deepEqual(told(userData), [[]]);
      await nextTurn(page, say);
      await siteCard(page, say, FORM);
      assert.deepEqual(told(userData), [[], [words.now]]);
      assert.equal(await page.locator("[data-part=steered]").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a message sent into a turn that is stopped waits, unread, for the next one over a restart",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const words = WORDS.en;
    const look = { language: "en", appearance: "light" } as const;
    const { app, userData } = await working("steer-messages-quit", look);
    let route = "";
    try {
      const { page } = app;
      await send(page, say, LINK);
      await box(page).fill(words.now);
      await shown(button(page, say("composer.steer")), { timeout: STEP_MS });
      await box(page).press("Enter");
      await marked(page, words.now, say("feed.steering"));
      route = page.url().slice(page.url().indexOf("#"));
    } finally {
      await app.close();
    }
    assert.deepEqual(told(userData), [[]]);
    // The stand-in counts its turns anew in each app, and the turn goes on by itself in this one.
    const turns = [{ calls: firstTurnCalls(FORM) }];
    writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
    const again = await startApp(userData, look);
    try {
      const { page } = again;
      await page.evaluate((hash) => {
        location.hash = hash;
      }, route);
      await shown(entry(page, words.now), { timeout: STEP_MS });
      await siteCard(page, say, FORM);
      assert.deepEqual(told(userData), [[], [words.now]]);
      assert.equal(await page.locator("[data-part=steered]").count(), 0);
    } finally {
      await again.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
