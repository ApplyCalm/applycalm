// Send comments on the CV changes card, and the turn that reads them: the agent gets the changes the
// person read with their comments, and what it proposes then takes their place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "@applycalm/core/applications";
import { dueTurn } from "@applycalm/core/fit";
import { messagesOf } from "@applycalm/core/messages";
import { listEntries, updateEntry } from "@applycalm/core/profile";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { approveTailoring, keepTailoring, waitingTailoring } from "@applycalm/core/tailor";
import { askedTailoring, keepSwitches } from "@applycalm/core/tailor-ask";
import { moveApplication } from "@applycalm/core/tracking";
import { Schema } from "effect";
import { connect } from "../../../../packages/harness-bridge/src/mcp-client.ts";
import { toApprove } from "../../src/main/cv-approval.ts";
import { askCvChanges, keepCvSwitches } from "../../src/main/cv-ask.ts";
import { type NextTurns, noteNotStarted } from "../../src/main/job-next.ts";
import type { TurnScope } from "../../src/main/job-run.ts";
import { tailoringTurn } from "../../src/main/job-tailor.ts";
import { first, link, SUMMARY, waiting } from "./cv-changes.ts";

type Waiting = Awaited<ReturnType<typeof waiting>>;

const turnOf = ({ folder, workspace, application }: Waiting) => {
  const next: NextTurns = {
    folder,
    workspace,
    changed: () => undefined,
    appLanguage: () => "en",
    playbooks: [],
    runTurn: async () => false,
    runIfIdle: async () => false,
  };
  return tailoringTurn(next, application, link);
};

const readTask = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      proposed: Schema.optionalKey(Schema.Unknown),
      newMessages: Schema.Array(Schema.String),
    }),
  ),
);
async function taskOf(scope: TurnScope) {
  const { turn } = scope;
  const { task } = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
  return readTask(task.slice(task.lastIndexOf("\n") + 1));
}

void test("each comment is kept beside the line it is about, apart from the person's messages", async () => {
  const { workspace, application, files, ask } = await waiting();
  assert.equal(await askCvChanges(files, ask), true);
  assert.deepEqual((await workspace(askedTailoring(application)))?.comments, [
    { index: 0, line: SUMMARY, text: "Shorter" },
    { index: 1, line: "Drew city maps", text: "Name the city.\nIt was Porto." },
  ]);
  assert.deepEqual(await workspace(messagesOf(application)), []);
  assert.equal(await workspace(dueTurn(application)), "tailor");
});

void test("comments on a CV that changed since the person read it are not sent", async () => {
  const { workspace, application, entry, files, ask } = await waiting();
  const held = (await workspace(listEntries)).find(({ id }) => id === entry);
  assert.ok(held);
  await workspace(updateEntry(entry, { ...held, bullets: [first, "Measured routes"] }));
  assert.equal(await askCvChanges(files, ask), false);
  assert.equal(await workspace(askedTailoring(application)), undefined);
  assert.equal(await workspace(dueTurn(application)), "none");
});

void test("comments sent as the application left work are not kept, so the card holds them", async () => {
  const { workspace, application, files, ask } = await waiting();
  await workspace(moveApplication(application, "archived"));
  assert.equal(await askCvChanges(files, ask), false);
  assert.equal(await workspace(askedTailoring(application)), undefined);
});

void test("comments on a CV approved meanwhile, or whose entry was kept out, are not sent", async () => {
  const approved = await waiting();
  await approved.workspace(approveTailoring(approved.application, [0], "resume.pdf"));
  assert.equal(await askCvChanges(approved.files, approved.ask), false);
  const { workspace, application, entry, files, ask } = await waiting();
  const held = (await workspace(listEntries)).find(({ id }) => id === entry);
  assert.ok(held);
  await workspace(updateEntry(entry, { ...held, useInCvs: false }));
  assert.equal(await askCvChanges(files, ask), false);
  assert.equal(await workspace(askedTailoring(application)), undefined);
});

void test("the turn after the comments reads the changes with what the person made of each", async () => {
  const held = await waiting();
  const { patches, files, ask } = held;
  assert.equal((await taskOf((await turnOf(held)).scope)).proposed, undefined);
  await askCvChanges(files, ask);
  const task = await taskOf((await turnOf(held)).scope);
  assert.deepEqual(task.proposed, [
    { change: patches[0], comment: "Shorter" },
    { change: patches[1], comment: "Name the city.\nIt was Porto." },
    { change: patches[2], turnedOff: true },
  ]);
  // The lines are the agent's, and a message is the person's own word.
  assert.deepEqual(task.newMessages, []);
});

void test("the next try reads the switches as the person left them after a stopped turn", async () => {
  const held = await waiting();
  await askCvChanges(held.files, held.ask);
  await held.workspace(keepSwitches(held.application, [0]));
  const task = await taskOf((await turnOf(held)).scope);
  assert.deepEqual(task.proposed, [
    { change: held.patches[0], turnedOff: true },
    { change: held.patches[1], comment: "Name the city.\nIt was Porto." },
    { change: held.patches[2] },
  ]);
});

void test("switches moved on a phone reach the card the computer shows, and refused ones do not", async () => {
  const held = await waiting();
  await askCvChanges(held.files, held.ask);
  const changed: number[] = [];
  const services = { files: held.files, changed: (id: number) => changed.push(id) };
  const application = String(held.application);
  await keepCvSwitches(services, { application, dropped: [0] });
  assert.deepEqual(changed, [held.application]);
  assert.deepEqual((await held.workspace(askedTailoring(held.application)))?.dropped, [0]);
  await assert.rejects(keepCvSwitches(services, { application, dropped: [99] }));
  assert.deepEqual(changed, [held.application]);
});

void test("switches of changes the agent has replaced turn off none of the new ones", async () => {
  const held = await waiting();
  const { workspace, application, files, ask } = held;
  await askCvChanges(files, ask);
  const services = { files, changed: () => undefined };
  const { revision } = ask;
  const late = { application: String(application), revision, dropped: [1] };
  assert.equal(await keepCvSwitches(services, late), undefined);
  const run = await workspace(startRun(application, "codex"));
  await workspace(keepTailoring(run, held.kept.slice(0, 2)));
  await workspace(endRun(run, "ended"));
  const { revision: now } = await workspace(toApprove(application, [], files.messages));
  await askCvChanges(files, { ...ask, revision: now, dropped: [] });
  assert.equal(await keepCvSwitches(services, late), "changed");
  assert.deepEqual((await workspace(askedTailoring(application)))?.dropped, []);
  // The computer's own page shows the changes it moves a switch of, and names none.
  assert.equal(
    await keepCvSwitches(services, { application: late.application, dropped: [1] }),
    undefined,
  );
  assert.deepEqual((await workspace(askedTailoring(application)))?.dropped, [1]);
  await workspace(approveTailoring(application, [0], "resume.pdf"));
  assert.equal(await keepCvSwitches(services, { ...late, revision: now }), "notWaiting");
});

const unused = () => assert.fail("Tailoring reached outside its CV tool");

/** Starts the revising turn of `held` in a run of its own, with its tools up and its task read. */
async function revising(held: Waiting) {
  await askCvChanges(held.files, held.ask);
  const { scope, keep } = await turnOf(held);
  const run = await held.workspace(startRun(held.application, "codex"));
  assert.ok(scope.tools);
  const server = await scope.tools({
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
  await taskOf(scope);
  return { server, keep };
}

const proposal = (entry: number) => ({
  name: "ac_resume_propose_diff",
  arguments: { patches: [{ kind: "replace_summary", text: "Draws city maps.", cites: [entry] }] },
});

void test("the changes proposed after the comments take the place of the ones the person read", async () => {
  const held = await waiting();
  const { server, keep } = await revising(held);
  try {
    await (await connect(server)).call("tools/call", proposal(held.entry));
    await keep(true);
    const now = await held.workspace(waitingTailoring(held.application));
    const [patch] = proposal(held.entry).arguments.patches;
    assert.deepEqual(now?.patches, [{ ...patch, line: "Draws maps." }]);
  } finally {
    await server.stop();
  }
});

void test("a turn that ends well and proposes nothing leaves the changes the person had not turned off", async () => {
  const held = await waiting();
  const { server, keep } = await revising(held);
  try {
    await keep(true);
    const now = await held.workspace(waitingTailoring(held.application));
    assert.deepEqual(now?.patches, held.kept.slice(0, 2));
    assert.equal(await held.workspace(dueTurn(held.application)), "none");
  } finally {
    await server.stop();
  }
});

void test("a stopped turn that proposes nothing leaves every change as it was, and tailoring due", async () => {
  const held = await waiting();
  const { server, keep } = await revising(held);
  try {
    assert.equal(await held.workspace(statusOf(held.application)), "in_progress");
    await keep(false);
    const now = await held.workspace(waitingTailoring(held.application));
    assert.deepEqual(now?.patches, held.kept);
    assert.equal(await held.workspace(dueTurn(held.application)), "tailor");
    assert.equal(await held.workspace(statusOf(held.application)), "needs_you");
  } finally {
    await server.stop();
  }
});

void test("a turn stopped before it corrected a refused change leaves every change as it was", async () => {
  const held = await waiting();
  const { server, keep } = await revising(held);
  try {
    const { patches } = proposal(held.entry).arguments;
    const refused = { kind: "remove_bullet", entry: held.entry, bullet: 9, cites: [held.entry] };
    const agent = await connect(server);
    const reply = await agent.call("tools/call", {
      name: "ac_resume_propose_diff",
      arguments: { patches: [...patches, refused] },
    });
    assert.match(JSON.stringify(reply), /"rejected":\[\{"index":1,"reason":"no_such_bullet"\}\]/);
    await keep(false);
    const now = await held.workspace(waitingTailoring(held.application));
    assert.deepEqual(now?.patches, held.kept);
    assert.equal(await held.workspace(dueTurn(held.application)), "tailor");
  } finally {
    await server.stop();
  }
});

void test("the CV the person approved while the turn ended stands over its late changes", async () => {
  const held = await waiting();
  const { server, keep } = await revising(held);
  try {
    await (await connect(server)).call("tools/call", proposal(held.entry));
    await held.workspace(approveTailoring(held.application, [0], "resume.pdf"));
    await keep(true);
    assert.equal(await held.workspace(waitingTailoring(held.application)), undefined);
    assert.equal(await held.workspace(dueTurn(held.application)), "pack");
  } finally {
    await server.stop();
  }
});

void test("comments whose turn another application took over note it, so Try again shows", async () => {
  const { workspace, application, files, ask } = await waiting();
  await askCvChanges(files, ask);
  await workspace(noteNotStarted(application, true));
  const last = (await workspace(runsOf(application))).at(-1)?.events.at(-1);
  assert.equal(last?.kind === "ended" && last.reason, "otherApplication");
  assert.equal(await workspace(statusOf(application)), "needs_you");
});
