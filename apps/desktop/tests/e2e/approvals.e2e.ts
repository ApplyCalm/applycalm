// What the agent asks before it acts, in a run with the person's own setup (ARCHITECTURE §3.3): a
// card shows it whole, takes one answer, and is a no when the run stops or the app quits. A locked
// run asks nothing. Codex is scripted, in its own protocol's shapes. Pictures in dist/e2e/approvals.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import {
  assertNoErrorsLogged,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  COMMAND,
  FILES,
  inProject,
  LONG_COMMAND,
  LONG_WORDS,
  PERMISSIONS,
  QUESTIONS,
  SERVER,
} from "./approval-asks.ts";
import {
  askedApp,
  asking,
  belowIn,
  cardOf,
  closeForms,
  keptAnswers,
  type Look,
  PICTURES,
  press,
  type Shot,
  shotsOf,
} from "./approval-steps.ts";
import { untilEnded } from "./fill-steps.ts";
import { attachmentShot, fitCard } from "./fit-steps.ts";
import { endings, heard, runsShown, shownId, stopNote } from "./job-steps.ts";
import type { Say } from "./messages.ts";

const neverInFront = watchFront();
after(closeForms);

const LOOKS: readonly Look[] = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
];

async function answerQuestions(page: Page, say: Say, shot: Shot) {
  const card = await asking(page, say("approval.questions"));
  await shown(page.locator("[data-next]").getByText(say("waiting.short.question")).first());
  // The header goes to it as it goes to a question about the form.
  await page.getByRole("button", { name: say("workspace.goToQuestion") }).click();
  const option = card.getByRole("button", { name: /Warm/ });
  assert.ok(await option.evaluate((element) => element === document.activeElement));
  const sends = card.getByRole("button", { name: say("question.send") });
  await option.click();
  await card.getByRole("textbox").last().fill("made-up");
  await shot("questions");
  await sends.click();
}

async function answerCommands(page: Page, say: Say, shot: Shot) {
  const command = await asking(page, say("approval.command"));
  await shown(command.getByText("U+202E", { exact: true }));
  await shown(command.getByText("/tmp/letters", { exact: true }));
  await shown(page.locator("[data-next]").getByText(say("waiting.short.approval")).first());
  await shot("command");
  await press(command, say("approval.allow"));

  const long = await asking(page, say("approval.command"));
  const end = long.getByRole("region", { name: say("approval.end") });
  await shown(end);
  const shownEnd = (await end.textContent()) ?? "";
  assert.ok(shownEnd.endsWith(LONG_WORDS.slice(LONG_WORDS.indexOf("; rm -r"))), shownEnd);
  await shot("long-command");
  // The box is still on its last line after the window went narrow and wide again.
  assert.ok((await belowIn(end)) <= 1, "the end is out of sight");
  // What is not on the card cannot be allowed, and one press puts the rest of this text there.
  const allow = long.getByRole("button", { name: say("approval.allow"), exact: true });
  assert.equal(await allow.isDisabled(), true);
  await press(long, say("approval.showMore"));
  await shown(long.getByText(say("approval.allShown"), { exact: true }));
  const whole = long.getByRole("region", { name: say("approval.commandLabel") });
  assert.equal((await whole.textContent())?.length, LONG_WORDS.length);
  // The end is what was out of sight, so the box opens on it and says where the rest is.
  assert.ok((await belowIn(whole)) <= 1, "the end is out of sight");
  await shown(long.getByText(say("approval.moreAbove"), { exact: true }));
  await shown(allow.and(page.locator(":enabled")));
  await shot("long-command-shown", "pressed");
  await press(long, say("approval.refuse"));
}

async function answerRest(page: Page, say: Say, shot: Shot) {
  const files = await asking(page, say("approval.files"));
  await shown(files.getByText(inProject("final.md"), { exact: true }));
  const changed = files.getByRole("region", { name: say("approval.changesLabel") });
  assert.match((await changed.textContent()) ?? "", /-Dear reader,\n\+Dear made-up reader,/u);
  await shot("files");
  await press(files, say("approval.allow"));

  const permissions = await asking(page, say("approval.permissions"));
  await shown(permissions.getByText(say("approval.lasts")));
  await shot("permissions");
  assert.equal(await permissions.getByRole("button", { name: say("approval.allow") }).count(), 0);
  await shown(permissions.getByRole("button", { name: say("approval.allowWork"), exact: true }));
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

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, a yes comes too late once a file stands where the change writes`,
    LIMIT,
    async () => {
      const path = join(freshFolder(`approvals-letters-${language}`), "letter.md");
      const changes = [{ path, kind: { type: "add" }, diff: "Dear made-up reader,\n" }];
      const starts = { type: "fileChange", id: "files", status: "inProgress", changes };
      const app = await askedApp(`approvals-late-${language}`, [{ ...FILES, starts }], {
        language,
        appearance,
      });
      const { page, say, userData } = app;
      try {
        const files = await asking(page, say("approval.files"));
        writeFileSync(path, "Another made-up letter\n");
        await press(files, say("approval.allow"));
        const why = page.getByText(say("approval.overtaken"), { exact: true });
        await shown(why, { timeout: STEP_MS });
        await fitCard(page, say);
        assert.deepEqual(heard(userData, FILES.method), [{ decision: "decline" }]);
        assert.deepEqual(await keptAnswers(page), ["overtaken"]);
        await why.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(PICTURES, `late-${language}-${appearance}.png`));
        assertNoErrorsLogged(userData);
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

void test(
  "Skip while a request waits is a no, and the skipped job asks nothing more",
  LIMIT,
  async () => {
    const late = { afterCalls: true } as const;
    const app = await askedApp("approvals-skip", [
      { ...COMMAND, ...late },
      { ...PERMISSIONS, ...late },
    ]);
    const { page, say, userData } = app;
    try {
      await asking(page, say("approval.command"));
      const fit = await fitCard(page, say);
      await fit.getByRole("button", { name: say("fit.skip"), exact: true }).click();
      await shown(cardOf(page), { state: "detached", timeout: STEP_MS });
      await shown(page.getByText(say("approval.unanswered"), { exact: true }), {
        timeout: STEP_MS,
      });
      await untilEnded(page, "ended");
      assert.deepEqual(await keptAnswers(page), ["unanswered"]);
      assert.deepEqual(heard(userData, COMMAND.method), [{ decision: "decline" }]);
      assert.equal(heard(userData, PERMISSIONS.method).length, 1);
      const [listed] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(listed?.status, "archived");
    } finally {
      await app.close();
    }
  },
);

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

void test(
  "a Codex with arguments of the person's own asks them in a locked run",
  LIMIT,
  async () => {
    const args = "-c approval_policy=on-request";
    const app = await askedApp("approvals-typed", [COMMAND], { ownSetup: false, args });
    const { page, say, userData } = app;
    try {
      await press(await asking(page, say("approval.command")), say("approval.allow"));
      await fitCard(page, say);
      assert.deepEqual(heard(userData, COMMAND.method), [{ decision: "accept" }]);
      const kinds = (await runsShown(page)).flatMap((run) => run.events.map(({ kind }) => kind));
      assert.equal(kinds.includes("ownSetup"), false);
      assertNoErrorsLogged(userData);
    } finally {
      await app.close();
    }
  },
);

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

void test("the app never came to the front while the tests ran", neverInFront);
