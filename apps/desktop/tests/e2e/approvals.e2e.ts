// What the agent asks before it acts, in a run with the person's own setup (ARCHITECTURE §3.3): a
// card shows it whole, takes one answer, and is a no when the run stops or the app quits. A locked
// run asks nothing. Codex is scripted, in its own protocol's shapes. Pictures in dist/e2e/approvals.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { FakeAsk } from "@applycalm/harness-bridge/fake-asks";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  assertNoErrorsLogged,
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  COMMAND,
  FILES,
  LONG_COMMAND,
  LONG_WORDS,
  PERMISSIONS,
  QUESTIONS,
  SERVER,
} from "./approval-asks.ts";
import { attachmentShot, FIT_TURN, fitCard, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import {
  endings,
  firstTurnCalls,
  heard,
  runsShown,
  send,
  shownId,
  siteCard,
  stopNote,
} from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const PICTURES = fileURLToPath(new URL("../../dist/e2e/approvals", import.meta.url));
mkdirSync(PICTURES, { recursive: true });
const WIDE = { width: 1280, height: 800 };
const NARROW = { width: 960, height: 640 };

interface Start {
  readonly language?: "en" | "ar";
  readonly appearance?: "light" | "dark";
  readonly ownSetup?: boolean;
}

/** The app with `asks` made on the turn after the site, and the site confirmed. */
async function askedApp(name: string, asks: readonly FakeAsk[], start: Start = {}) {
  const { language = "en", appearance = "light", ownSetup = true } = start;
  const userData = freshFolder(name);
  const turns = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, { ...FIT_TURN, asks }];
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  const options = { language, appearance, ownSetup };
  const app = await startApp(userData, options);
  const say = messagesOf(language);
  try {
    await importCvs(app.page);
    await send(app.page, say, LINK);
    const site = await siteCard(app.page, say, FORM);
    await site.getByRole("button", { name: say("site.confirm") }).click();
  } catch (error) {
    await app.close();
    throw error;
  }
  return { ...app, say, userData, options };
}

const cardOf = (page: Page) => page.locator('[data-part="approval"]');

/** The card that asks `title`, once the page shows it. */
async function asking(page: Page, title: string): Promise<Locator> {
  const card = cardOf(page).filter({ hasText: title });
  await shown(card.getByRole("heading", { name: title }), { timeout: STEP_MS });
  assert.equal(await cardOf(page).count(), 1);
  return card;
}

const press = (card: Locator, name: string) =>
  card.getByRole("button", { name, exact: true }).click();

/** How each request of the application the page shows was kept and ended. */
const keptAnswers = async (page: Page) =>
  (await runsShown(page))
    .flatMap((run) => run.events)
    .flatMap((event) => (event.kind === "approvalAnswer" ? [event.answer] : []));

async function answerQuestions(page: Page, say: Say, shot: Shot) {
  const card = await asking(page, say("approval.questions"));
  const sends = card.getByRole("button", { name: say("question.send") });
  assert.equal(await sends.isDisabled(), true);
  await card.getByRole("button", { name: /Warm/ }).click();
  await card.getByRole("textbox").last().fill("made-up");
  assert.equal(await sends.isDisabled(), false);
  await shot("questions");
  await sends.click();
}

const LOOKS = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
] as const;
type Look = (typeof LOOKS)[number];
type Shot = (name: string) => Promise<void>;

/** Whether the person can press the card's last button without scrolling the feed. */
async function assertInReach(page: Page) {
  const reach = await cardOf(page).evaluate((card) => {
    const feed = card.closest('[data-part="feed"]');
    const button = [...card.querySelectorAll("button")].at(-1);
    if (feed === null || button === undefined) return "no button in the feed";
    const foot = button.getBoundingClientRect().bottom;
    return foot <= feed.getBoundingClientRect().bottom + 1 ? "in reach" : "below the feed";
  });
  assert.equal(reach, "in reach");
}

/** Takes the card's picture in a narrow and a wide window, both with its buttons in reach. */
const shotsOf =
  (page: Page, look: Look): Shot =>
  async (name) => {
    const start = join(PICTURES, `${name}-${look.language}-${look.appearance}`);
    for (const [size, file] of [
      [NARROW, `${start}-narrow.png`],
      [WIDE, `${start}.png`],
    ] as const) {
      await setPageSize(page, size);
      await shown(cardOf(page));
      await assertInReach(page);
      await attachmentShot(page, file);
    }
  };

async function answerCommands(page: Page, say: Say, shot: Shot) {
  const command = await asking(page, say("approval.command"));
  await shown(command.getByText("U+202E", { exact: true }));
  await shown(command.getByText("/tmp/letters", { exact: true }));
  await shown(page.locator("[data-next]").getByText(say("waiting.approval")).first());
  await shot("command");
  await press(command, say("approval.allow"));

  const long = await asking(page, say("approval.command"));
  const end = long.getByRole("region", { name: say("approval.end") });
  await shown(end);
  assert.match((await end.textContent()) ?? "", /; rm -r \/Users\/made-up\/letters\/old$/u);
  await shot("long-command");
  // The box is still on its last line after the window went narrow and wide again.
  const below = await end.evaluate((box) => box.scrollHeight - box.scrollTop - box.clientHeight);
  assert.ok(below <= 1, `${below} px of the end are out of sight`);
  // What is not on the card cannot be allowed, and one press puts the rest of this text there.
  const allow = long.getByRole("button", { name: say("approval.allow"), exact: true });
  assert.equal(await allow.isDisabled(), true);
  await press(long, say("approval.showMore"));
  await shown(long.getByText(say("approval.allShown"), { exact: true }));
  const whole = long.getByRole("region", { name: say("approval.commandLabel") });
  assert.equal((await whole.textContent())?.length, LONG_WORDS.length);
  assert.equal(await allow.isDisabled(), false);
  await shot("long-command-shown");
  await press(long, say("approval.refuse"));
}

async function answerRest(page: Page, say: Say, shot: Shot) {
  const files = await asking(page, say("approval.files"));
  await shown(files.getByText("/Users/made-up/letters/final.md", { exact: true }));
  const changed = files.getByRole("region", { name: say("approval.changesLabel") });
  assert.match((await changed.textContent()) ?? "", /-Dear reader,\n\+Dear made-up reader,/u);
  await shot("files");
  await press(files, say("approval.allow"));

  const permissions = await asking(page, say("approval.permissions"));
  await shown(permissions.getByText(say("approval.lasts")));
  await shot("permissions");
  await press(permissions, say("approval.refuse"));

  const server = await asking(page, say("approval.server"));
  const sent = server.getByRole("region", { name: say("approval.sends") });
  assert.match((await sent.textContent()) ?? "", /"from": "archive"/u);
  await shot("server");
  await press(server, say("approval.allow"));
  await answerQuestions(page, say, shot);
}

/** What Codex was told, request by request. */
function assertHeard(userData: string) {
  assert.deepEqual(heard(userData, COMMAND.method), [
    { decision: "accept" },
    { decision: "decline" },
  ]);
  assert.deepEqual(heard(userData, FILES.method), [{ decision: "accept" }]);
  assert.deepEqual(heard(userData, SERVER.method), [
    { action: "accept", content: { from: "archive" }, _meta: null },
  ]);
  assert.deepEqual(heard(userData, QUESTIONS.method), [
    { answers: { tone: { answers: ["Warm"] }, constructor: { answers: ["made-up"] } } },
  ]);
}

/** The runs keep that it asked and how that ended, with none of what it asked for. */
async function assertKept(page: Page) {
  const answers = ["allowed", "refused", "allowed", "refused", "allowed", "allowed"];
  assert.deepEqual(await keptAnswers(page), answers);
  const kept = JSON.stringify(await runsShown(page));
  for (const word of ["tidy", "letters", "reader", "Warm", "made-up archive"])
    assert.equal(kept.includes(word), false, word);
}

for (const look of LOOKS) {
  void test(
    `in ${look.language}, each request shows what it wants, and one press answers it`,
    LIMIT,
    async () => {
      const asks = [COMMAND, LONG_COMMAND, FILES, PERMISSIONS, SERVER, QUESTIONS];
      const app = await askedApp(`approvals-${look.language}`, asks, look);
      const { page, say, userData } = app;
      const shot = shotsOf(page, look);
      try {
        await answerCommands(page, say, shot);
        await answerRest(page, say, shot);
        await fitCard(page, say);
        assert.equal(await cardOf(page).count(), 0);
        await shown(page.getByText(say("approval.answered"), { exact: true }));
        await overShot(page, look);
        assertHeard(userData);
        await assertKept(page);
        assertNoErrorsLogged(userData);
      } finally {
        await app.close();
      }
    },
  );
}

/** The lines the answered requests leave in the feed. */
async function overShot(page: Page, look: Look) {
  await page.getByText("made-up-notes").first().scrollIntoViewIfNeeded();
  await attachmentShot(page, join(PICTURES, `over-${look.language}-${look.appearance}.png`));
}

void test(
  "a request answered once, or in a run that is over, takes no other answer",
  LIMIT,
  async () => {
    const app = await askedApp("approvals-once", [COMMAND, FILES]);
    const { page, say, userData } = app;
    try {
      await asking(page, say("approval.command"));
      const id = shownId(page);
      const view = await page.evaluate((job) => window.applycalm.getJob(job), id);
      const [waiting] = view.approvals ?? [];
      assert.ok(waiting);
      const { run, number } = waiting;
      await page.evaluate(
        async ({ job, given }) => {
          await window.applycalm.answerApproval(job, { ...given, allowed: false });
          await window.applycalm.answerApproval(job, { ...given, allowed: true });
        },
        { job: id, given: { run, number } },
      );
      const files = await asking(page, say("approval.files"));
      assert.deepEqual(heard(userData, COMMAND.method), [{ decision: "decline" }]);
      assert.deepEqual(await keptAnswers(page), ["refused"]);
      await press(files, say("approval.allow"));
      await fitCard(page, say);
      await page.evaluate(
        ({ job, given }) => window.applycalm.answerApproval(job, { ...given, allowed: true }),
        { job: id, given: { run, number } },
      );
      assert.deepEqual(await keptAnswers(page), ["refused", "allowed"]);
    } finally {
      await app.close();
    }
  },
);

void test("Stop while a request waits is a no, and its card asks nothing more", LIMIT, async () => {
  const app = await askedApp("approvals-stop", [COMMAND]);
  const { page, say } = app;
  try {
    await asking(page, say("approval.command"));
    await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
    await shown(stopNote(page, say), { timeout: STEP_MS });
    await shown(page.getByText(say("approval.unanswered"), { exact: true }));
    assert.equal(await cardOf(page).count(), 0);
    assert.deepEqual(await keptAnswers(page), ["unanswered"]);
    assert.equal((await endings(page)).at(-1), "ended: byPerson");
  } finally {
    await app.close();
  }
});

void test("a quit while a request waits is a no, which the next start shows", LIMIT, async () => {
  const app = await askedApp("approvals-quit", [COMMAND]);
  const { page, say, userData, options } = app;
  let id = "";
  try {
    await asking(page, say("approval.command"));
    id = shownId(page);
  } finally {
    await app.close();
  }
  const again = await startApp(userData, options);
  try {
    await again.page.goto(`applycalm://app/index.html#workspace/${id}`);
    await shown(again.page.getByText(say("approval.unanswered"), { exact: true }), {
      timeout: STEP_MS,
    });
    assert.equal(await cardOf(again.page).count(), 0);
    assert.deepEqual(await keptAnswers(again.page), ["unanswered"]);
  } finally {
    await again.close();
  }
});

void test("a locked run refuses what Codex asks, and shows no card", LIMIT, async () => {
  const app = await askedApp("approvals-locked", [COMMAND, FILES], { ownSetup: false });
  const { page, say, userData } = app;
  try {
    await fitCard(page, say);
    assert.deepEqual(heard(userData, COMMAND.method), [{ decision: "decline" }]);
    assert.deepEqual(heard(userData, FILES.method), [{ decision: "decline" }]);
    const kinds = (await runsShown(page)).flatMap((run) => run.events.map(({ kind }) => kind));
    assert.equal(kinds.includes("approval"), false);
    assert.equal(await page.getByText(say("approval.askedCommand")).count(), 0);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
