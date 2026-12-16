// The turn an application is due (ARCHITECTURE §5): a job on LinkedIn or Indeed runs its job turn
// as one on any other site, and one started from words runs its search first.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { keepMessage } from "@applycalm/core/messages";
import { endRun, startRun } from "@applycalm/core/runs";
import { goOn, type NextTurns, searchThenJob } from "../../src/main/job-next.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("an application whose job is on LinkedIn runs its job turn as any other", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const workspace = openWorkspace(folder);
    const link = "https://www.linkedin.com/jobs/view/987654";
    const application = await workspace(
      addApplication({
        company: null,
        roleTitle: "Staff Engineer",
        location: null,
        sourceUrl: link,
        status: "in_progress",
      }),
    );
    const ran: string[] = [];
    await goOn(
      {
        workspace,
        folder,
        changed: () => undefined,
        playbooks: [],
        appLanguage: () => "en",
        // The turn ends badly here, so nothing follows it.
        runTurn: async (scope) => {
          ran.push("link" in scope ? scope.link : "a search");
          return false;
        },
        runIfIdle: async () => false,
      },
      application,
      link,
    );
    assert.deepEqual(ran, [link]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

const WORDS = "Orchard Lane, support engineer";
const POSTING = "https://orchard-lane.example/careers/support-engineer";
const LATER = "It is the remote one.";
const SEARCH = `a search for ${JSON.stringify({ words: WORDS })}`;

/**
 * An application started from WORDS in an app set to Arabic, and turns that note what ran: a search whose searches list
 * `listed` and that answers POSTING, and a job turn that ends badly, so nothing follows it.
 */
async function named(folder: string, listed: readonly string[]) {
  const workspace = openWorkspace(folder);
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: null,
      status: "in_progress",
    }),
  );
  await workspace(keepMessage(application, WORDS));
  const ran: string[] = [];
  const next: NextTurns = {
    workspace,
    folder,
    changed: () => undefined,
    playbooks: [],
    appLanguage: () => "ar",
    runTurn: async (scope) => {
      if (!("search" in scope)) {
        ran.push("a turn that stops the one at work");
        return false;
      }
      ran.push(`a search for ${scope.turn.task.slice(scope.turn.task.lastIndexOf("\n") + 1)}`);
      const run = await workspace(startRun(application, "codex"));
      if (listed.length > 0) await scope.search.found(listed);
      await scope.search.said(POSTING);
      const note = await scope.search.settle(run);
      await workspace(endRun(run, note === undefined ? "ended" : "failed", note));
      return note === undefined;
    },
    // The turn after a search is the app's own, so it starts only when no turn is at work. It
    // reads its words once at work.
    runIfIdle: async (scope) => {
      if ("search" in scope) return false;
      const { turn } = scope;
      const { task } = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
      ran.push(`${scope.link} ${task.slice(task.lastIndexOf("\n") + 1)}`);
      return false;
    },
  };
  return { application, next, ran };
}

void test("a search that found the page goes on to the job's first turn, which reads the words", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const { application, next, ran } = await named(folder, [POSTING]);
    await searchThenJob(next, application);
    const data = JSON.stringify({
      link: POSTING,
      messages: [WORDS],
      newMessages: [],
      appLanguage: "ar",
    });
    assert.deepEqual(ran, [SEARCH, `${POSTING} ${data}`]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("a search that found no page starts no other turn, and Try again searches once more", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const { application, next, ran } = await named(folder, []);
    await searchThenJob(next, application);
    assert.deepEqual(ran, [SEARCH]);
    // A message sent since is kept, and the search still reads the starting words alone.
    await next.workspace(keepMessage(application, LATER));
    await goOn(next, application, null);
    assert.deepEqual(ran, [SEARCH, SEARCH]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("a message sent before the page was found is new to the job's first turn, the words are not", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const { application, next, ran } = await named(folder, [POSTING]);
    // No turn has read it: the search reads the starting words alone.
    await next.workspace(keepMessage(application, LATER));
    await searchThenJob(next, application);
    const data = JSON.stringify({
      link: POSTING,
      messages: [WORDS, LATER],
      newMessages: [LATER],
      appLanguage: "ar",
    });
    assert.deepEqual(ran, [SEARCH, `${POSTING} ${data}`]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("a press while the application's search is at work, or once its page is kept, searches nothing", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const { application, next, ran } = await named(folder, [POSTING]);
    // Two presses of Try again: both read the application before either search kept a page.
    await Promise.all([searchThenJob(next, application), goOn(next, application, null)]);
    const data = JSON.stringify({
      link: POSTING,
      messages: [WORDS],
      newMessages: [],
      appLanguage: "ar",
    });
    assert.deepEqual(ran, [SEARCH, `${POSTING} ${data}`]);
    // A press that read the application before the page was kept, and came after.
    await searchThenJob(next, application);
    assert.deepEqual(ran, [SEARCH, `${POSTING} ${data}`]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
