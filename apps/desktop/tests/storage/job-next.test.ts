// The turn an application is due (ARCHITECTURE §5): a job on LinkedIn or Indeed runs its job turn
// as one on any other site, and one started from words runs its search first.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { handOff } from "@applycalm/core/fill";
import { noteHeld } from "@applycalm/core/held-forms";
import { clearWords } from "@applycalm/core/message-clear";
import { keepMessage, startFromWords } from "@applycalm/core/messages";
import { removeCv } from "@applycalm/core/remove-cv";
import { askSite, endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { Clock, Effect, Scheduler, Schema } from "effect";
import {
  confirmedTurns,
  goOn,
  jobTurnOf,
  type NextTurns,
  noteNotStarted,
  searchThenJob,
  turnThenFit,
} from "../../src/main/job-next.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";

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

/** The clock of the app, which tells `dated` each time a date is asked of it. */
const telling = (clock: Clock.Clock, dated: () => void): Clock.Clock => ({
  currentTimeMillisUnsafe: () => clock.currentTimeMillisUnsafe(),
  currentTimeMillis: Effect.suspend(() => {
    dated();
    return clock.currentTimeMillis;
  }),
  currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
  currentTimeNanos: clock.currentTimeNanos,
  monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
  monotonicTimeNanos: clock.monotonicTimeNanos,
  sleep: (duration) => clock.sleep(duration),
});

/**
 * Notes a turn of `application` as not started while a form is held, `steps` steps after the note
 * was dated, as each gives way to the other at every step. Answers whether the note was over by then.
 */
const heldDuringNote = (application: number, steps: number) => {
  const note = { dated: false, over: false };
  const noting = Effect.gen(function* () {
    const clock = telling(yield* Clock.Clock, () => {
      note.dated = true;
    });
    yield* Effect.provideService(noteNotStarted(application, false), Clock.Clock, clock);
    note.over = true;
  });
  const holding = Effect.gen(function* () {
    while (!note.dated) yield* Effect.yieldNow;
    for (let step = 0; step < steps; step += 1) yield* Effect.yieldNow;
    const { over } = note;
    yield* noteHeld(application, { form: "4f0c", site: "apply.workable.example" });
    return over;
  });
  return Effect.all([holding, noting], { concurrency: "unbounded" }).pipe(
    Effect.map(([over]) => over),
    Effect.provideService(Scheduler.MaxOpsBeforeYield, 1),
  );
};

void test("a form held while a turn is noted as not started keeps its own note", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const workspace = openWorkspace(folder);
    const job = { company: null, roleTitle: "Staff Engineer", location: null };
    const sourceUrl = "https://orchard-lane.example/jobs/1";
    for (let steps = 0, over = false; !over; steps += 1) {
      const added = addApplication({ ...job, sourceUrl, status: "in_progress" });
      const application = await workspace(added);
      await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
      over = await workspace(heldDuringNote(application, steps));
      const kinds = (await workspace(runsOf(application))).at(-1)?.events.map(({ kind }) => kind);
      assert.deepEqual(kinds?.toSorted(), ["ended", "held"], `held after ${String(steps)} steps`);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

// ApplyCalm cannot tell the address, so a run that goes on by itself asks again.
void test("a yes for one run goes to the first turn alone", async () => {
  const once = { name: "corp", address: null, service: "Amazon Bedrock", hash: "made-up" };
  const heard: unknown[] = [];
  const runTurn: NextTurns["runTurn"] = async (scope) => {
    heard.push([scope.recipient, scope.once]);
    return true;
  };
  const next: NextTurns = {
    workspace: async () => {
      throw new Error("no turn here reads the workspace");
    },
    folder: "",
    changed: () => undefined,
    playbooks: [],
    appLanguage: () => "en",
    runTurn,
    runIfIdle: runTurn,
  };
  const turns = confirmedTurns(next, { recipient: "provider.json", once });
  const scope = {
    application: 1,
    link: "https://kestrel-jobs.example/jobs/12",
    turn: { prompt: "", compactPrompt: "", task: "" },
  };
  await turns.runTurn(scope);
  await turns.runIfIdle(scope);
  assert.deepEqual(heard, [
    ["provider.json", once],
    ["provider.json", undefined],
  ]);
});

const told = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ handedBack: Schema.optionalKey(Schema.Boolean) })),
);

void test("a first turn that gave the tab to the person starts no other, and their Hand back starts one told of it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const workspace = openWorkspace(folder);
    const link = "https://kestrel-jobs.example/jobs/12";
    const untitled = { company: null, roleTitle: null, location: null, sourceUrl: link };
    const application = await workspace(addApplication({ ...untitled, status: "in_progress" }));
    const handedBack: unknown[] = [];
    // The first turn hands over at a sign-in, and the person writes before it ends.
    const runTurn: NextTurns["runTurn"] = async (scope) => {
      if ("search" in scope) return assert.fail("no search is due");
      const { turn } = scope;
      const run = await workspace(startRun(application, "codex"));
      const { task } = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
      handedBack.push(told(task.slice(task.lastIndexOf("\n") + 1)).handedBack);
      if (handedBack.length > 1) return false;
      await workspace(handOff(run, { reason: "login_required", message: "Please sign in." }));
      await workspace(keepMessage(application, "I am signing in now."));
      await workspace(endRun(run, "ended"));
      return true;
    };
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      appLanguage: () => "en",
      runTurn,
      runIfIdle: runTurn,
    };
    await turnThenFit(next, { application, link, turn: jobTurnOf(next, application, link) });
    assert.deepEqual(handedBack, [undefined]);
    await goOn(next, application, link, true);
    assert.deepEqual(handedBack, [undefined, true]);
    // One that waits in the line is told of it too, once its turn comes.
    const asked: unknown[] = [];
    const line: NextTurns["line"] = async (_application, asks) => void asked.push(asks);
    await goOn({ ...next, line, asks: { front: true } }, application, link, true);
    assert.deepEqual(asked, [{ front: true, handedBack: true }]);
    // Try again starts the turn with nothing handed back.
    await goOn(next, application, link);
    assert.deepEqual(handedBack, [undefined, true, undefined]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

const searchData = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      refused: Schema.optionalKey(Schema.String),
      handedBack: Schema.optionalKey(Schema.Boolean),
    }),
  ),
);

void test("the turn after Not this site and a Hand back still names the site the person turned down", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const workspace = openWorkspace(folder);
    const link = "https://kestrel-jobs.example/jobs/12";
    const refused = "https://not-kestrel.example/apply/12";
    const untitled = { company: null, roleTitle: null, location: null, sourceUrl: link };
    const application = await workspace(addApplication({ ...untitled, status: "in_progress" }));
    const run = await workspace(startRun(application, "codex"));
    const evidence = "The posting links here.";
    await workspace(proposeRoute(run, { kind: "employer_site", url: refused, evidence }));
    await workspace(askSite(run, "not-kestrel.example"));
    await workspace(answerCard(application, { domain: "not-kestrel.example", confirmed: false }));
    const next = { workspace, appLanguage: () => "en" as const, changed: () => undefined };
    const { task } = await jobTurnOf(next, application, link, true)();
    assert.deepEqual(searchData(task.slice(task.lastIndexOf("\n") + 1)), {
      refused,
      handedBack: true,
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("a fit turn whose last CV the person removed while it worked says no CV is left", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const workspace = openWorkspace(folder);
    const link = "https://kestrel-jobs.example/jobs/12";
    const untitled = { company: null, roleTitle: null, location: null, sourceUrl: link };
    const application = await workspace(addApplication({ ...untitled, status: "in_progress" }));
    const job = { company: "Kestrel Maps", role: "Engineer", description: "Draws maps." };
    await workspace(recordJob(folder, application, { ...job, language: "en" }));
    const first = await workspace(startRun(application, "codex"));
    const evidence = "Only on the board.";
    await workspace(proposeRoute(first, { kind: "board_only", evidence }));
    await workspace(endRun(first, "ended"));
    const blank = { name: "Maps", language: "en", title: "", summary: "", entryIds: [] };
    const cv = await workspace(addCv({ ...blank, template: "clean-classic" }));
    let changes = 0;
    const runTurn: NextTurns["runTurn"] = async () => {
      const run = await workspace(startRun(application, "codex"));
      await workspace(removeCv(cv));
      await workspace(endRun(run, "ended"));
      return true;
    };
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => {
        changes += 1;
      },
      playbooks: [],
      appLanguage: () => "en",
      runTurn,
      runIfIdle: runTurn,
    };
    await goOn(next, application, link);
    const runs = await workspace(runsOf(application));
    assert.equal(runs.length, 2);
    assert.deepEqual(
      runs.at(-1)?.events.map(({ kind }) => kind),
      ["noCv"],
    );
    assert.equal(changes, 1);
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
  const application = await workspace(startFromWords(WORDS));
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
      const run = await workspace(startRun(application, "codex"));
      const { task = "" } = (await scope.search.turn(run)) ?? {};
      ran.push(`a search for ${task.slice(task.lastIndexOf("\n") + 1)}`);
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

void test("Try again searches for nothing the person cleared, and for what they wrote since", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const { application, next, ran } = await named(folder, []);
    await searchThenJob(next, application);
    assert.equal(await next.workspace(clearWords(application)), true);
    // With no words left, no search runs and the page offers no Try again.
    assert.equal((await next.workspace(storedJob(application))).due, "none");
    await goOn(next, application, null);
    assert.deepEqual(ran, [SEARCH]);
    const words = "Birch Mill, support engineer";
    await next.workspace(keepMessage(application, words));
    assert.equal((await next.workspace(storedJob(application))).due, "search");
    await goOn(next, application, null);
    assert.deepEqual(ran, [SEARCH, `a search for ${JSON.stringify({ words })}`]);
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
