// Desktop main-process helpers for Journey C prepared packs and email drafts: verifies mailto
// opening reads only the stored draft from SQLite and refuses applications without a draft, and
// that the pack turn reads the saved answers once its run is at work.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { Statement } from "effect/sql";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { keepPictures } from "@applycalm/core/attachments";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { keepMessage } from "@applycalm/core/messages";
import { keepEmailDraft } from "@applycalm/core/pack";
import { addEntry } from "@applycalm/core/profile";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import {
  editSavedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
} from "@applycalm/core/saved-answers";
import { storageLayer } from "@applycalm/core/storage";
import { approveTailoring, keepTailoring, waitingTailoring } from "@applycalm/core/tailor";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { refusalOf } from "@applycalm/harness-bridge/tools/person-reader";
import { goOn, type NextTurns } from "../../src/main/job-next.ts";
import { stopTurn } from "../../src/main/job-cleanup.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { failingServer } from "../failing-server.ts";
import { jobDocument } from "../../src/main/job-document.ts";
import { testFolder } from "./folder.ts";
import { openEmailDraft, packTurnScope } from "../../src/main/job-pack.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { ownCodexOnly } from "./targets.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Cedar Loom",
  role: "Frontend Engineer",
  description: "Email careers@cedarloom.example with your CV.",
  language: "en",
};
const ENTRY = {
  type: "role" as const,
  org: "Harbor Grid",
  title: "Frontend Engineer",
  startDate: "2022-01",
  endDate: null,
  bullets: ["Built accessible UI components"],
  skills: ["TypeScript"],
  useInCvs: true,
  roleId: null,
};

const BY_EMAIL = { kind: "email" as const, evidence: "Posting gives email." };
const ON_BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };

async function setupFit(
  folder: string,
  workspace: Workspace,
  route: typeof BY_EMAIL | typeof ON_BOARD,
) {
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.com/cedar-loom/frontend",
      status: "in_progress",
    }),
  );
  await workspace(recordJob(folder, application, JOB));
  const entry = await workspace(addEntry(ENTRY));
  const cv = await workspace(
    addCv({
      name: "Frontend CV",
      language: "en",
      title: "Frontend engineer",
      summary: "Frontend engineer.",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  const first = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(first, route));
  return { application, cv, first };
}

async function setupApp(
  folder: string,
  workspace: Workspace,
  route: typeof BY_EMAIL | typeof ON_BOARD,
) {
  const { application, cv, first } = await setupFit(folder, workspace, route);
  await workspace(
    proposeCv(first, { cv, reasons: ["Fits"], fit: { strengths: ["TypeScript"], gaps: [] } }),
  );
  await workspace(chooseCv(application, cv, "en"));
  await workspace(keepTailoring(first, []));
  await workspace(approveTailoring(application, [], "resume.pdf"));
  await workspace(endRun(first, "ended"));
  return application;
}

void test("a new email handoff waits for an earlier document copy from another job", async () => {
  const folder = testFolder("mail-copy");
  const workspace = openWorkspace(folder);
  const application = await setupApp(folder, workspace, BY_EMAIL);
  const emailRun = await workspace(startRun(application, "codex"));
  const body = "Example application. ".repeat(120);
  await workspace(
    keepEmailDraft(folder, emailRun, {
      to: "careers@cedarloom.example",
      subject: "Application",
      body,
    }),
  );
  const other = testFolder("earlier-document");
  const read = openWorkspace(other);
  const id = await setupApp(other, read, ON_BOARD);
  const text = "Sample document";
  await read(keepPictures(other, id, "Read.", [{ name: "example.pdf", size: 521, text }]));
  const destination = join(folder, "paste.txt");
  const write = (value: string) => writeFile(destination, value);
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let pending = true;
  const first = jobDocument(
    read,
    other,
    { application: String(id), document: 1, copy: text },
    async (value) => {
      started.resolve();
      await release.promise;
      await write(value);
      pending = false;
    },
  );
  await Promise.race([started.promise, first.then(() => assert.fail("Missing document copy"))]);
  const email = openEmailDraft(
    (query) => {
      assert.equal(pending, false, "The document could overwrite the email");
      return workspace(query);
    },
    application,
    async (url) => {
      assert.equal(new URL(url).searchParams.has("body"), false);
      assert.equal(await readFile(destination, "utf8"), body);
    },
    write,
  );
  release.resolve();
  assert.deepEqual(await Promise.all([first, email]), [text, { bodyCopied: true }]);
  assert.equal(await readFile(destination, "utf8"), body);
});

void test("openEmailDraft builds a safe mailto URL from SQLite and refuses missing drafts", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-pack-"));
  const workspace = openWorkspace(folder);
  try {
    const application = await setupApp(folder, workspace, BY_EMAIL);
    const opened: string[] = [];
    const copied: string[] = [];
    const openExternal = async (url: string) => {
      opened.push(url);
    };
    await assert.rejects(() =>
      openEmailDraft(workspace, application, openExternal, (t) => void copied.push(t)),
    );
    assert.equal(opened.length, 0);

    const emailRun = await workspace(startRun(application, "codex"));
    await workspace(
      keepEmailDraft(folder, emailRun, {
        to: "careers@cedarloom.example",
        subject: "Application: Frontend Engineer",
        body: "Hello team, please find my CV attached.",
      }),
    );
    const result = await openEmailDraft(
      workspace,
      application,
      openExternal,
      (t) => void copied.push(t),
    );
    assert.deepEqual(result, { bodyCopied: false });
    assert.deepEqual(copied, []);
    assert.deepEqual(opened, [
      "mailto:careers@cedarloom.example?subject=Application%3A%20Frontend%20Engineer&body=Hello%20team%2C%20please%20find%20my%20CV%20attached.",
    ]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("an email whose subject is too long for the mail app's address is copied with it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-pack-"));
  const workspace = openWorkspace(folder);
  try {
    const application = await setupApp(folder, workspace, BY_EMAIL);
    const run = await workspace(startRun(application, "codex"));
    const draft = { to: "jobs@imaginary.example", subject: "応".repeat(250), body: "Hello team" };
    await workspace(keepEmailDraft(folder, run, draft));
    const copied: string[] = [];
    const result = await openEmailDraft(
      workspace,
      application,
      async (url) => assert.equal(url, `mailto:${draft.to}`),
      (text) => void copied.push(text),
    );
    assert.deepEqual(result, { bodyCopied: true, subjectCopied: true });
    assert.deepEqual(copied, [`${draft.subject}\n\n${draft.body}`]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** Saves `answer` to `question`, as the person does on a card of `application`. */
async function saved(workspace: Workspace, application: number, question: string, answer: string) {
  const run = await workspace(startRun(application, "codex"));
  const number = await workspace(askQuestion(run, { question }));
  await workspace(endRun(run, "ended"));
  await workspace(answerQuestion(application, { number, text: answer, save: true }));
}

const LINK = "https://jobs.example.com/cedar-loom/frontend";
const unexpectedTab = () => assert.fail("Unexpected tab access");

async function failedClose(
  folder: string,
  workspace: Workspace,
  application: number,
  during?: (() => Promise<void>) | "stopAtSave",
) {
  const failures: unknown[] = [];
  let launches = 0;
  let stopped: Promise<void> | undefined;
  const saving: Statement.Transformer = (statement) =>
    Effect.sync(() => {
      const sql = statement.compile()[0];
      if (!stopped && sql.includes("UPDATE agent_runs SET") && sql.includes("ended_at"))
        stopped = assert.rejects(stopTurn(runs, application, "byPerson"), /Failed to close tools/);
      return statement;
    });
  const stopAtSave: Workspace = (effect) =>
    workspace(effect.pipe(Effect.provideService(Statement.CurrentTransformer, saving)));
  const runs = sharedRuns(
    {
      workspace: during === "stopAtSave" ? stopAtSave : workspace,
      folder,
      runs: folder,
      tab: unexpectedTab,
      takeFailed: unexpectedTab,
      cleanupFailed: (error) => failures.push(error),
      changed: (id) => assert.equal(id, application),
      appLanguage: () => "en",
      playbooks: [],
      heldForms: () => new Set(),
      harness: () => {
        launches += 1;
        return fakeHarness(
          [],
          launches === 1 && typeof during === "function" ? { released: during } : {},
        );
      },
      targets: ownCodexOnly,
      agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    },
    readerManager(unexpectedTab, () => undefined),
  );
  const { next } = nextTurnsOf(runs, oneAtATime());
  const runTurn: NextTurns["runTurn"] = (scope) => {
    assert.ok("link" in scope);
    return next.runTurn({ ...scope, tools: failingServer });
  };
  const turn = goOn({ ...next, runTurn }, application, LINK);
  if (during === "stopAtSave") {
    await assert.rejects(turn, /Failed to close tools/);
    assert.ok(stopped);
    await stopped;
    assert.deepEqual(failures, []);
    return launches;
  }
  await turn;
  assert.equal(failures.length, 1);
  assert.match(String(failures[0]), /Failed to close tools/);
  return launches;
}

void test("a CV choice made during fit starts tailoring even if the fit tools fail to close", async () => {
  const folder = testFolder("fit-close");
  const workspace = openWorkspace(folder);
  const { application, cv, first } = await setupFit(folder, workspace, ON_BOARD);
  await workspace(endRun(first, "ended"));
  const choose = async () => {
    const fit = (await workspace(runsOf(application))).at(-1);
    assert.ok(fit);
    await workspace(proposeCv(fit.id, { cv, reasons: ["Fits"], fit: { strengths: [], gaps: [] } }));
    await workspace(chooseCv(application, cv, "en"));
  };
  assert.equal(await failedClose(folder, workspace, application, choose), 2);
  assert.deepEqual((await workspace(waitingTailoring(application)))?.patches, []);
});

for (const [route, stop] of [
  [ON_BOARD, false],
  [ON_BOARD, true],
  [BY_EMAIL, false],
] as const) {
  const timing = stop ? " with Stop during save" : "";
  void test(`an incomplete ${route.kind} turn offers Try again after a failed tool close${timing}`, async () => {
    const folder = testFolder("incomplete-" + route.kind);
    const workspace = openWorkspace(folder);
    const application = await setupApp(folder, workspace, route);
    assert.equal(
      await failedClose(folder, workspace, application, stop ? "stopAtSave" : undefined),
      1,
    );
    const end = (await workspace(runsOf(application))).at(-1)?.events.at(-1);
    assert.equal(end?.kind === "ended" && end.reason, "stopped");
  });
}

const PARTS = ["Day", "Year", "Month", "Date", "Name", "Branch", "Answer", "Code"];
/** A made-up question of nine lines of parts in brackets, which takes about half a second to read. */
const slowQuestion = (mark: string): string =>
  Array.from({ length: 9 }, (_, line) =>
    Array.from(
      { length: 8 },
      (_none, at) => `${PARTS[(line * 8 + at) % 8] ?? ""}(${mark}x${line}y${at})`,
    ).join(":"),
  ).join("\n");

/** Runs `body` on a board-only application whose CV is approved, with a clock it moves by `tick`. */
async function withPack(
  body: (next: NextTurns, application: number, tick: () => Promise<void>) => Promise<void>,
) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-pack-"));
  const runtime = ManagedRuntime.make(Layer.merge(storageLayer(folder), TestClock.layer()));
  const workspace: Workspace = (effect) => runtime.runPromise(effect);
  const tick = () => runtime.runPromise(TestClock.adjust("1 second"));
  const next: NextTurns = {
    workspace,
    folder,
    changed: () => undefined,
    playbooks: [],
    appLanguage: () => "en",
    runTurn: () => Promise.resolve(false),
    runIfIdle: () => Promise.resolve(false),
  };
  try {
    await body(next, await setupApp(folder, workspace, ON_BOARD), tick);
  } finally {
    await runtime.dispose();
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("the pack turn reads the saved answers once its run is at work, so one saved after it was asked for is told", () =>
  withPack(async (next, application) => {
    const { turn } = await packTurnScope(next, application, LINK);
    await saved(next.workspace, application, "Notice period", "4 weeks");
    assert.equal(typeof turn, "function");
    const { task } = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
    assert.match(task, /4 weeks/);
  }));

void test("the pack turn tells as new a message sent while the CV waited, though its run started since", () =>
  withPack(async (next, application, tick) => {
    await tick();
    await next.workspace(keepMessage(application, "Please lead with the design system work."));
    const { turn } = await packTurnScope(next, application, LINK);
    await tick();
    // As a turn begins: its run is kept before the turn reads its words.
    await next.workspace(startRun(application, "codex"));
    const { task } = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
    const { newMessages } = JSON.parse(task.slice(task.lastIndexOf("\n") + 1));
    assert.deepEqual(newMessages, ["Please lead with the design system work."]);
  }));

void test("the pack turn tells no answer the person removed or changed while the reader read its question", () =>
  withPack(async (next, application) => {
    await saved(next.workspace, application, slowQuestion("a"), "Kept the books.");
    await saved(next.workspace, application, "Notice period", "4 weeks");
    await saved(next.workspace, application, "Earliest start date", "From 1 March");
    // The first read of the store after the scope's is the pack turn's, of the answers it hands
    // the reader, so the person's changes below come after it.
    let read: (() => void) | undefined;
    const watched: NextTurns = {
      ...next,
      workspace: async (effect) => {
        const done = await next.workspace(effect);
        read?.();
        return done;
      },
    };
    const { turn } = await packTurnScope(watched, application, LINK);
    const taken = new Promise<void>((resolve) => (read = resolve));
    // Four reads hold the reader until the changes are made, and the pack's read waits behind them.
    const stop = new AbortController();
    const held = ["b1", "b2", "b3", "b4"].map((mark) =>
      refusalOf({ question: slowQuestion(mark) }, stop.signal),
    );
    const reading = typeof turn === "function" ? turn(new AbortController().signal) : turn;
    await taken;
    for (const { id, answer } of await next.workspace(listSavedAnswers)) {
      if (answer === "Kept the books.") await next.workspace(removeSavedAnswer(id));
      if (answer === "4 weeks") await next.workspace(editSavedAnswer(id, "6 weeks"));
    }
    stop.abort();
    const [last] = (await Promise.allSettled(held)).slice(-1);
    assert.equal(last?.status, "rejected");
    const { task } = await reading;
    assert.deepEqual(JSON.parse(task.slice(task.lastIndexOf("\n") + 1)).savedAnswers, [
      { question: "Earliest start date", answer: "From 1 March", language: "en" },
    ]);
  }));
