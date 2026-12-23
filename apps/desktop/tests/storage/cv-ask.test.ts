// Send comments on the CV changes card, and the turn that reads them: the agent gets the changes the
// person read with their comments, and what it proposes then takes their place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob, statusOf } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, dueTurn, proposeCv } from "@applycalm/core/fit";
import { messagesOf } from "@applycalm/core/messages";
import { addEntry, listEntries, updateEntry } from "@applycalm/core/profile";
import { endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { approveTailoring, keepTailoring, waitingTailoring } from "@applycalm/core/tailor";
import { bound, type Patch } from "@applycalm/resume-engine/patches";
import { Schema } from "effect";
import { createInstance } from "i18next";
import { connect } from "../../../../packages/harness-bridge/src/mcp-client.ts";
import en from "../../locales/en/app.json" with { type: "json" };
import { toApprove } from "../../src/main/cv-approval.ts";
import { askCvChanges } from "../../src/main/cv-ask.ts";
import { type NextTurns, notePausedApproval } from "../../src/main/job-next.ts";
import type { TurnScope } from "../../src/main/job-run.ts";
import { tailoringTurn } from "../../src/main/job-tailor.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const link = "https://jobs.example.com/maps";
const [first, second] = ["Drew street maps", "Measured distances"];
const SUMMARY = "Cartographer who draws the street maps of a whole city.";

/** An application whose job the agent read, with a CV of one entry to tailor. */
async function chosen(folder: string, workspace: Workspace) {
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
      company: "Sample Maps",
      role: "Cartographer",
      description: "Draw maps.",
      language: "en",
    }),
  );
  const entry = await workspace(
    addEntry({
      type: "role",
      org: "Sample Geo",
      title: "Cartographer",
      startDate: null,
      endDate: null,
      bullets: [first, second],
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
      summary: "Draws maps.",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  return { application, entry, cv };
}

/** An application whose three proposed changes wait on the person, as the app keeps them. */
async function waiting() {
  const folder = testFolder("cv-ask");
  const workspace = openWorkspace(folder);
  const messages = createInstance();
  await messages.init({ resources: { en: { app: en } }, lng: "en", defaultNS: "app" });
  const { application, entry, cv } = await chosen(folder, workspace);
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
  await workspace(proposeCv(run, { cv, reasons: ["Maps"], fit: { strengths: [], gaps: [] } }));
  await workspace(chooseCv(application, cv, "en"));
  const patches: Patch[] = [
    { kind: "replace_summary", text: SUMMARY, cites: [entry] },
    { kind: "rewrite_bullet", entry, bullet: 0, text: "Drew city maps", cites: [entry] },
    { kind: "remove_bullet", entry, bullet: 1, cites: [entry] },
  ];
  const shown = {
    summary: "Draws maps.",
    skills: [],
    entries: [{ id: entry, bullets: [first, second] }],
  };
  const kept = bound(shown, patches);
  await workspace(keepTailoring(run, kept));
  await workspace(endRun(run, "ended"));
  const files = { folder, workspace, messages, faces: async () => [] };
  const { revision } = await workspace(toApprove(application, [], messages));
  const ask = {
    application: String(application),
    revision,
    comments: [
      { index: 0, text: "Shorter" },
      { index: 1, text: "Name the city.\nIt was Porto." },
    ],
    dropped: [2],
  };
  return { folder, workspace, application, entry, patches, kept, files, ask };
}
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

const WORDS = `> ${SUMMARY}\nShorter\n\n> Drew city maps\nName the city.\nIt was Porto.`;

void test("the comments go into the thread under the lines they are about, and tailoring is due again", async () => {
  const { workspace, application, files, ask } = await waiting();
  assert.equal(await askCvChanges(files, ask), true);
  const sent = await workspace(messagesOf(application));
  assert.deepEqual(
    sent.map(({ text }) => text),
    [WORDS],
  );
  assert.equal(await workspace(dueTurn(application)), "tailor");
});

void test("comments on a CV that changed since the person read it are not sent", async () => {
  const { workspace, application, entry, files, ask } = await waiting();
  const held = (await workspace(listEntries)).find(({ id }) => id === entry);
  assert.ok(held);
  await workspace(updateEntry(entry, { ...held, bullets: [first, "Measured routes"] }));
  assert.equal(await askCvChanges(files, ask), false);
  assert.deepEqual(await workspace(messagesOf(application)), []);
  assert.equal(await workspace(dueTurn(application)), "none");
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
  assert.deepEqual(task.newMessages, [WORDS]);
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
    browser: unused,
    drive: unused,
    helpers: unused,
    page: unused,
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
    await agent.call("tools/call", {
      name: "ac_resume_propose_diff",
      arguments: { patches: [...patches, refused] },
    });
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
  await workspace(notePausedApproval(application, true));
  const last = (await workspace(runsOf(application))).at(-1)?.events.at(-1);
  assert.equal(last?.kind === "ended" && last.reason, "otherApplication");
  assert.equal(await workspace(statusOf(application)), "needs_you");
});
