import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv, EntryKeptOut, listCvs } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { changeEntry } from "@applycalm/core/keep-out";
import { addEntry, listEntries, updateEntry } from "@applycalm/core/profile";
import { proposeRoute, startRun } from "@applycalm/core/runs";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { waitingTailoring } from "@applycalm/core/tailor";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Schema } from "effect";
import { Statement } from "effect/sql";
import { connect } from "../../../../packages/harness-bridge/src/mcp-client.ts";
import { goOn, type NextTurns } from "../../src/main/job-next.ts";
import { nextTurnsOf, type TurnScope } from "../../src/main/job-run.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { failingServer } from "../failing-server.ts";
import { tailoringTurn } from "../../src/main/job-tailor.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";
import { ownCodexOnly } from "./targets.ts";

const link = "https://jobs.example.com/maps";
const shared = "Drew street maps";
const privateLine = "Edited a private atlas";

async function choose(folder: string, workspace: Workspace) {
  const application = await workspace(
    addApplication({
      sourceUrl: link,
      company: null,
      roleTitle: null,
      location: null,
      status: "in_progress",
    }),
  );
  await workspace(
    recordJob(folder, application, {
      company: "Kestrel Maps",
      role: "Cartographer",
      description: "Draw maps.",
      language: "en",
    }),
  );
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
  const entry = await workspace(
    addEntry({
      type: "role",
      org: "Sample Maps",
      title: "Cartographer",
      startDate: null,
      endDate: null,
      bullets: [shared],
      skills: [],
      useInCvs: true,
      roleId: null,
    }),
  );
  const cv = await workspace(
    addCv({
      name: "Maps",
      language: "en",
      title: "Cartographer",
      summary: "",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  await workspace(
    proposeCv(run, {
      cv,
      reasons: ["Map work"],
      fit: { strengths: [], gaps: [] },
    }),
  );
  await workspace(chooseCv(application, cv, "en"));
  return application;
}

function queued(folder: string, workspace: Workspace, application: number) {
  return tailoringTurn(
    {
      folder,
      workspace,
      changed: () => undefined,
      appLanguage: () => "en",
      playbooks: [],
      runTurn: async () => false,
      runIfIdle: async () => false,
    },
    application,
    link,
  );
}

async function taskOf(scope: TurnScope) {
  const words =
    typeof scope.turn === "function" ? await scope.turn(new AbortController().signal) : scope.turn;
  return words.task;
}

async function taskFor(folder: string, workspace: Workspace, application: number) {
  return taskOf((await queued(folder, workspace, application)).scope);
}

async function waiting() {
  const folder = testFolder("job-tailor");
  const workspace = openWorkspace(folder);
  const application = await choose(folder, workspace);
  const [entry] = await workspace(listEntries);
  const [cv] = await workspace(listCvs);
  assert.ok(entry && cv);
  return { workspace, application, entry, cv, ...(await queued(folder, workspace, application)) };
}

void test("an entry excluded while tailoring waits never reaches the agent", async () => {
  const { workspace, entry, cv, scope } = await waiting();
  await workspace(
    changeEntry(entry.id, { ...entry, useInCvs: false, bullets: [privateLine] }, [cv.id]),
  );
  const task = await taskOf(scope);
  assert.ok(task.includes("Draw maps."));
  assert.ok(!task.includes(shared) && !task.includes(privateLine));
});

void test("an excluded entry still listed in the CV blocks the task before it reaches the agent", async () => {
  const { workspace, entry, scope } = await waiting();
  await workspace(updateEntry(entry.id, { ...entry, useInCvs: false, bullets: [privateLine] }));
  await assert.rejects(taskOf(scope), EntryKeptOut);
});

const unused = () => assert.fail("Tailoring reached outside its CV tool");

function failingClose(run: NextTurns["runTurn"]) {
  const closing = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const runTurn: typeof run = (scope) => {
    assert.ok("tools" in scope && scope.tools);
    const tools = scope.tools;
    return run({
      ...scope,
      tools: async (made) => {
        const server = await tools(made);
        const stop = async () => {
          await server.stop();
          closing.resolve();
          await release.promise;
          await (await failingServer()).stop();
        };
        return { ...server, stop };
      },
    });
  };
  return { runTurn, closing, release };
}

void test("Try again and a message during failed shutdown keep one CV proposal without a second run", async () => {
  const folder = testFolder("job-tailor");
  const workspace = openWorkspace(folder);
  const application = await choose(folder, workspace);
  const [entry] = await workspace(listEntries);
  assert.ok(entry);
  const patch = { kind: "replace_summary", text: "Map editor", cites: [entry.id] };
  const call = { name: "ac_resume_propose_diff", arguments: { patches: [patch] } };
  let starts = 0;
  const runs = sharedRuns(
    {
      folder,
      workspace,
      runs: folder,
      harness: () => {
        starts += 1;
        return fakeHarness([call]);
      },
      targets: ownCodexOnly,
      agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
      tab: unused,
      takeFailed: unused,
      cleanupFailed: unused,
      changed: (id) => assert.equal(id, application),
      playbooks: [],
      heldForms: () => new Set(),
      appLanguage: () => "en",
    },
    readerManager(unused, () => undefined),
  );
  const { next, retry, unlessAtWork, stillCurrent } = nextTurnsOf(runs, oneAtATime());
  const { runTurn, closing, release } = failingClose(next.runTurn);
  const done = assert.rejects(
    goOn({ ...next, runTurn }, application, link),
    /Failed to close tools/,
  );
  await Promise.race([closing.promise, done]);
  try {
    await goOn(retry(stillCurrent(application)), application, link);
    await goOn(unlessAtWork(stillCurrent(application)), application, link);
  } finally {
    release.resolve();
    await done;
  }
  assert.equal(starts, 1);
  assert.deepEqual((await workspace(waitingTailoring(application)))?.patches, [
    { ...patch, line: "" },
  ]);
});

async function startTools(scope: TurnScope, run: number) {
  assert.ok(scope.tools);
  return scope.tools({
    run,
    cwd: "",
    browser: unused,
    drive: unused,
    helpers: unused,
    page: unused,
    steps: unused,
    fields: unused,
    threads: undefined,
    looked: () => false,
  });
}

const replyOf = Schema.decodeUnknownSync(
  Schema.Struct({
    isError: Schema.Boolean,
    structuredContent: Schema.Unknown,
  }),
);

void test("the tool refuses a citation excluded after setup and before the task starts", async () => {
  const { workspace, application, entry, cv, scope, keep } = await waiting();
  const server = await startTools(scope, await workspace(startRun(application, "codex")));
  try {
    await workspace(changeEntry(entry.id, { ...entry, useInCvs: false }, [cv.id]));
    await taskOf(scope);
    const agent = await connect(server);
    const patch = { kind: "replace_summary", text: "Map editor", cites: [entry.id] };
    const reply = await agent.call("tools/call", {
      name: "ac_resume_propose_diff",
      arguments: { patches: [patch] },
    });
    assert.deepEqual(replyOf(reply.result), {
      isError: false,
      structuredContent: { accepted: [], rejected: [{ index: 0, reason: "unknown_entry" }] },
    });
    await keep(true);
    assert.deepEqual((await workspace(waitingTailoring(application)))?.patches, []);
  } finally {
    await server.stop();
  }
});

void test("the tool checks and keeps the line the agent read at the start of tailoring", async () => {
  const { workspace, application, entry, scope, keep } = await waiting();
  const server = await startTools(scope, await workspace(startRun(application, "codex")));
  try {
    const line = "Mapped railways";
    await workspace(changeEntry(entry.id, { ...entry, bullets: [shared, line] }, []));
    const task = await taskOf(scope);
    await workspace(changeEntry(entry.id, entry, []));
    const agent = await connect(server);
    const patch = { kind: "remove_bullet", entry: entry.id, bullet: 1, cites: [entry.id] };
    const reply = await agent.call("tools/call", {
      name: "ac_resume_propose_diff",
      arguments: { patches: [patch] },
    });
    assert.deepEqual(replyOf(reply.result), {
      isError: false,
      structuredContent: { accepted: [0], rejected: [] },
    });
    await keep(false);
    assert.deepEqual((await workspace(waitingTailoring(application)))?.patches, [
      { ...patch, line, copies: 1 },
    ]);
    assert.ok(task.includes(line));
  } finally {
    await server.stop();
  }
});

void test("tailoring can read the chosen CV while a tool server holds a write", async () => {
  const folder = testFolder("job-tailor");
  const workspace = openWorkspace(folder);
  const application = await choose(folder, workspace);
  const writer = new DatabaseSync(join(folder, DATABASE_FILE));
  try {
    writer.exec("BEGIN IMMEDIATE");
    assert.ok((await taskFor(folder, workspace, application)).includes(shared));
  } finally {
    writer.close();
  }
});

// Another connection can save the new wording only together with the person's exclusion.
function exclude(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  db.exec("UPDATE cvs SET entry_ids_json = '[]'");
  db.prepare("UPDATE experience_items SET use_in_cvs = 0, verified_bullets_json = ?").run(
    JSON.stringify([privateLine]),
  );
  db.exec("COMMIT");
}

for (const read of [1, 2]) {
  void test(`a profile edit before entry read ${read} cannot send excluded text for tailoring`, async () => {
    const folder = testFolder("job-tailor");
    const workspace = openWorkspace(folder);
    const application = await choose(folder, workspace);
    const editor = new DatabaseSync(join(folder, DATABASE_FILE));
    try {
      editor.exec("PRAGMA busy_timeout = 0");
      let reads = 0;
      const edit: Statement.Transformer = (statement) =>
        Effect.sync(() => {
          if (statement.compile()[0].includes("FROM experience_items") && ++reads === read) {
            exclude(editor);
          }
          return statement;
        });
      const task = await taskFor(
        folder,
        (effect) =>
          workspace(effect.pipe(Effect.provideService(Statement.CurrentTransformer, edit))),
        application,
      );
      assert.ok(reads >= read);
      assert.deepEqual((await workspace(listCvs))[0]?.entryIds, []);
      assert.ok(!task.includes(privateLine), "The agent received the excluded edit");
      assert.ok(task.includes(shared));
    } finally {
      editor.close();
    }
  });
}
