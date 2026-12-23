// The person's comments on the changes a tailoring turn proposed: the agent is asked for them
// again, and until it answers the changes it proposed before still wait on the person.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Layer } from "effect";
import type { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, recordJob, statusOf } from "../src/applications.ts";
import { addCv } from "../src/cvs.ts";
import { chooseCv, dueTurn, proposeCv } from "../src/fit.ts";
import { messagesOf, toldMessages } from "../src/messages.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { addEntry } from "../src/profile.ts";
import type { KeptPatch } from "../src/run-events.ts";
import { startHelperRun } from "../src/helpers.ts";
import { endWorkingRuns, goesOn, leftOver } from "../src/resume.ts";
import { endRun, proposeRoute, runsOf, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import {
  approveTailoring,
  keepTailoring,
  NoSuchChange,
  NoTailoringWaiting,
  TailoringKept,
  waitingTailoring,
} from "../src/tailor.ts";
import {
  askedTailoring,
  askForChanges,
  keepSwitches,
  markAsked,
  NoTailoringNow,
} from "../src/tailor-ask.ts";
import { moveApplication } from "../src/tracking.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const NOW = Date.UTC(2026, 11, 23, 9, 0);
const MINUTE = 60_000;
const inStore = <A, E>(
  folder: string,
  effect: Effect.Effect<A, E, SqlClient.SqlClient>,
  minute = 0,
) =>
  run(
    Layer.merge(storageLayer(folder), TestClock.layer()),
    TestClock.setTime(NOW + minute * MINUTE).pipe(Effect.andThen(effect)),
  );
const failure = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  inStore(folder, Effect.flip(effect));

const PATCHES = (role: number): readonly KeptPatch[] => [
  { kind: "replace_summary", text: "Frontend engineer who draws delivery maps.", cites: [role] },
  { kind: "remove_bullet", entry: role, bullet: 0, cites: [role], line: "Built the renderer" },
];
const LINES = ["Frontend engineer who draws delivery maps.", "Built the renderer"];
const comment = (index: number, text: string) => ({ index, line: LINES[index] ?? "", text });
const COMMENTS = [comment(0, "Shorter")];
const ASK = { comments: COMMENTS, dropped: [1] };

/** An application whose tailoring run kept two changes and ended a minute after it started. */
const waiting = async (folder: string) => {
  const application = await inStore(
    folder,
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
      status: "in_progress",
    }),
  );
  await inStore(
    folder,
    recordJob(folder, application, {
      company: "Kestrel Maps",
      role: "Frontend Engineer, Maps",
      description: "Kestrel Maps draws delivery maps.",
      language: "en",
    }),
  );
  const first = await inStore(folder, startRun(application, "codex"));
  await inStore(folder, proposeRoute(first, { kind: "board_only", evidence: "On the board." }));
  const role = await inStore(
    folder,
    addEntry({
      type: "role",
      org: "Lumen Atlas",
      title: "Frontend Engineer",
      startDate: "2021-03",
      endDate: null,
      bullets: ["Built the renderer"],
      skills: [],
      useInCvs: true,
      roleId: null,
    }),
  );
  const cv = await inStore(
    folder,
    addCv({
      name: "Maps",
      language: "en",
      title: "Frontend engineer",
      summary: "Draws maps.",
      entryIds: [role],
      template: "clean-classic",
    }),
  );
  await inStore(
    folder,
    proposeCv(first, { cv, reasons: ["Map work"], fit: { strengths: [], gaps: [] } }),
  );
  await inStore(folder, chooseCv(application, cv, "en"));
  await inStore(folder, endRun(first, "ended"));
  const tailoring = await inStore(folder, startRun(application, "codex"), 1);
  await inStore(folder, endRun(tailoring, "ended"), 2);
  await inStore(folder, keepTailoring(tailoring, PATCHES(role)), 2);
  return { application, role, cv, tailoring };
};

void test("the person's comments make the tailoring due again, and the agent's line is no word of theirs", () =>
  inFolder(async (folder) => {
    const { application, role } = await waiting(folder);
    assert.equal(await inStore(folder, askedTailoring(application)), undefined);
    await inStore(folder, askForChanges(application, ASK), 3);
    assert.equal(await inStore(folder, dueTurn(application)), "tailor");
    // It is the turn on them, once at work, that takes the card from the person.
    assert.equal(await inStore(folder, statusOf(application)), "needs_you");
    assert.deepEqual(await inStore(folder, askedTailoring(application)), {
      patches: PATCHES(role),
      ...ASK,
    });
    // A later turn trusts a message as the person's word, and the line is the agent's.
    assert.deepEqual(await inStore(folder, messagesOf(application)), []);
    assert.deepEqual((await inStore(folder, toldMessages(application))).newMessages, []);
  }));

void test("the changes proposed before still wait while the agent works on the comments, and can be approved", () =>
  inFolder(async (folder) => {
    const { application, role, cv, tailoring } = await waiting(folder);
    await inStore(folder, askForChanges(application, ASK), 3);
    const revising = await inStore(folder, startRun(application, "codex"), 4);
    await inStore(folder, endRun(revising, "failed", { kind: "ended", reason: "stopped" }), 5);
    assert.deepEqual(await inStore(folder, waitingTailoring(application)), {
      run: tailoring,
      cv,
      patches: PATCHES(role),
    });
    await inStore(folder, approveTailoring(application, [0], "resume.pdf"), 6);
    assert.equal(await inStore(folder, dueTurn(application)), "pack");
    assert.equal(await inStore(folder, askedTailoring(application)), undefined);
    // The stopped turn's changes come too late: the CV the person approved stands.
    const late = await failure(folder, keepTailoring(revising, []));
    assert.ok(late instanceof TailoringKept);
  }));

void test("the changes the agent proposes after the comments replace the ones before", () =>
  inFolder(async (folder) => {
    const { application, role, cv } = await waiting(folder);
    await inStore(folder, askForChanges(application, ASK), 3);
    const revising = await inStore(folder, startRun(application, "codex"), 4);
    const revised: readonly KeptPatch[] = [
      { kind: "replace_summary", text: "Draws delivery maps.", cites: [role] },
    ];
    await inStore(folder, keepTailoring(revising, revised), 5);
    assert.deepEqual(await inStore(folder, waitingTailoring(application)), {
      run: revising,
      cv,
      patches: revised,
    });
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    assert.equal(await inStore(folder, askedTailoring(application)), undefined);
    assert.equal(await inStore(folder, statusOf(application)), "needs_you");
    const again = await failure(folder, keepTailoring(revising, []));
    assert.ok(again instanceof TailoringKept);
    // The person can comment on the new ones too.
    await inStore(folder, askForChanges(application, { comments: COMMENTS, dropped: [] }), 6);
    assert.deepEqual((await inStore(folder, askedTailoring(application)))?.patches, revised);
  }));

void test("comments with nothing waiting, or on a change that is not there, are not kept", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    const wrong = [
      { comments: [comment(2, "Shorter")], dropped: [] },
      { comments: [...COMMENTS, ...COMMENTS], dropped: [] },
      { comments: COMMENTS, dropped: [2] },
    ];
    for (const ask of wrong)
      assert.ok(
        (await failure(folder, askForChanges(application, ask))) instanceof NoSuchChange,
        JSON.stringify(ask),
      );
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await inStore(folder, approveTailoring(application, [0], "resume.pdf"), 3);
    const none = await failure(folder, askForChanges(application, ASK));
    assert.ok(none instanceof NoTailoringWaiting);
  }));

void test("comments are refused while no turn can answer them: out of work, or the posting closed", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    const refused = async (minute: number) => {
      const why = await inStore(folder, Effect.flip(askForChanges(application, ASK)), minute);
      assert.ok(why instanceof NoTailoringNow);
      assert.equal(await inStore(folder, askedTailoring(application)), undefined);
    };
    await inStore(folder, moveApplication(application, "archived"), 3);
    await refused(4);
    assert.equal(await inStore(folder, statusOf(application)), "archived");
    await inStore(folder, moveApplication(application, "needs_you"), 5);
    await inStore(folder, keepPostingAnswer(application, "closed"), 6);
    await refused(7);
  }));

void test("a comment and an approval go with the last run, so the feed keeps them in the order they came", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    await inStore(folder, askForChanges(application, ASK), 3);
    const stopped = await inStore(folder, startRun(application, "codex"), 4);
    await inStore(folder, endRun(stopped, "failed", { kind: "ended", reason: "byPerson" }), 5);
    await inStore(folder, askForChanges(application, ASK), 6);
    await inStore(folder, approveTailoring(application, [0], "resume.pdf"), 7);
    const last = (await inStore(folder, runsOf(application))).at(-1);
    assert.deepEqual(
      [last?.id, last?.events.map(({ kind }) => kind)],
      [stopped, ["ended", "tailorAsked", "tailorApproved"]],
    );
  }));

void test("the switches the person moved after their comments are the ones the next try reads", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    const asked = () => inStore(folder, askedTailoring(application));
    await inStore(folder, keepSwitches(application, [0]), 3);
    assert.equal(await asked(), undefined);
    await inStore(folder, askForChanges(application, ASK), 3);
    await inStore(folder, keepSwitches(application, []), 4);
    assert.deepEqual((await asked())?.dropped, []);
    // Turned off after the comment on it, so the comment asks for nothing more, until it is on again.
    await inStore(folder, keepSwitches(application, [0, 1]), 5);
    const off = await asked();
    assert.deepEqual([off?.comments, off?.dropped], [[], [0, 1]]);
    await inStore(folder, keepSwitches(application, [1]), 6);
    assert.deepEqual((await asked())?.comments, COMMENTS);
    assert.ok(
      (await failure(folder, keepSwitches(application, [2]))) instanceof NoSuchChange,
      "a change that is not there",
    );
  }));

void test("comments sent after a stopped turn, whose own turn a crash forestalled, are left over", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    await inStore(folder, askForChanges(application, ASK), 3);
    assert.equal(await inStore(folder, leftOver(application)), true);
    const stopped = await inStore(folder, startRun(application, "codex"), 4);
    await inStore(folder, endRun(stopped, "failed", { kind: "ended", reason: "byPerson" }), 5);
    // The stop's own Try again serves them.
    assert.equal(await inStore(folder, leftOver(application)), false);
    await inStore(folder, askForChanges(application, ASK), 6);
    assert.equal(await inStore(folder, leftOver(application)), true);
  }));

void test("after a crash in the turn on their comments, the card waits on the person again", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    await inStore(folder, askForChanges(application, ASK), 3);
    await inStore(folder, startRun(application, "codex"), 4);
    await inStore(folder, markAsked(application, "in_progress"), 4);
    await inStore(folder, endWorkingRuns, 5);
    assert.equal(await inStore(folder, statusOf(application)), "needs_you");
    assert.deepEqual(await inStore(folder, goesOn), [
      { application, link: "https://jobs.example.com/kestrel-maps/frontend" },
    ]);
  }));

void test("a crash with only the person's own helper at work moves no application", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    const before = await inStore(folder, statusOf(application));
    await inStore(folder, askForChanges(application, ASK), 3);
    await inStore(folder, markAsked(application, "in_progress"), 3);
    const [parent] = await inStore(folder, runsOf(application));
    assert.ok(parent);
    const asked = { harness: "claude", task: "Read it again", by: "person" } as const;
    await inStore(folder, startHelperRun(parent.id, asked), 4);
    await inStore(folder, endWorkingRuns, 5);
    assert.deepEqual(
      [before, await inStore(folder, statusOf(application))],
      ["needs_you", "in_progress"],
    );
  }));

void test("comments no turn answered stay with the ones sent after them", () =>
  inFolder(async (folder) => {
    const { application, role } = await waiting(folder);
    const ask = (one: ReturnType<typeof comment>, dropped: number[], minute: number) =>
      inStore(folder, askForChanges(application, { comments: [one], dropped }), minute);
    const asked = () => inStore(folder, askedTailoring(application));
    await ask(comment(0, "Shorter"), [], 3);
    await ask(comment(1, "Keep it"), [1], 4);
    assert.deepEqual(await asked(), {
      patches: PATCHES(role),
      comments: [comment(0, "Shorter"), comment(1, "Keep it")],
      dropped: [1],
    });
    // The latest comment on a change stands, and one the person turned off since asks for nothing.
    await ask(comment(1, "Name the map"), [0, 1], 5);
    assert.deepEqual((await asked())?.comments, [comment(1, "Name the map")]);
    await inStore(
      folder,
      keepTailoring(await inStore(folder, startRun(application, "codex"), 6), PATCHES(role)),
      7,
    );
    await ask(comment(0, "Longer"), [], 8);
    assert.deepEqual((await asked())?.comments, [comment(0, "Longer")]);
  }));

void test("changes whose comments no turn answered are marked as waiting on the person, and others are left", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    const status = () => inStore(folder, statusOf(application));
    await inStore(folder, markAsked(application, "in_progress"), 3);
    assert.equal(await status(), "needs_you");
    await inStore(folder, askForChanges(application, ASK), 3);
    await inStore(folder, markAsked(application, "needs_you"), 4);
    assert.equal(await status(), "needs_you");
    await inStore(folder, markAsked(application, "in_progress"), 5);
    assert.equal(await status(), "in_progress");
    await inStore(folder, moveApplication(application, "archived"), 6);
    await inStore(folder, markAsked(application, "needs_you"), 7);
    assert.equal(await status(), "archived");
  }));
