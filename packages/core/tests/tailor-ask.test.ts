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
import { addEntry } from "../src/profile.ts";
import type { KeptPatch } from "../src/run-events.ts";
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
import { askedTailoring, askForChanges, markAsked } from "../src/tailor-ask.ts";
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
const COMMENTS = [{ index: 0, text: "Shorter" }];
const ASK = { comments: COMMENTS, dropped: [1] };
const MESSAGE = "> Frontend engineer who draws delivery maps.\nShorter";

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

void test("the person's comments make the tailoring due again, with their words in the thread", () =>
  inFolder(async (folder) => {
    const { application, role } = await waiting(folder);
    assert.equal(await inStore(folder, askedTailoring(application)), undefined);
    await inStore(folder, askForChanges(application, ASK, MESSAGE), 3);
    assert.equal(await inStore(folder, dueTurn(application)), "tailor");
    assert.equal(await inStore(folder, statusOf(application)), "in_progress");
    assert.deepEqual(await inStore(folder, askedTailoring(application)), {
      patches: PATCHES(role),
      ...ASK,
    });
    const sent = await inStore(folder, messagesOf(application));
    assert.deepEqual(
      sent.map(({ text }) => text),
      [MESSAGE],
    );
    // The turn that follows reads them as new, so the agent can answer in words too.
    assert.deepEqual((await inStore(folder, toldMessages(application))).newMessages, [MESSAGE]);
  }));

void test("the changes proposed before still wait while the agent works on the comments, and can be approved", () =>
  inFolder(async (folder) => {
    const { application, role, cv, tailoring } = await waiting(folder);
    await inStore(folder, askForChanges(application, ASK, MESSAGE), 3);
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
    await inStore(folder, askForChanges(application, ASK, MESSAGE), 3);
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
    await inStore(folder, askForChanges(application, { comments: COMMENTS, dropped: [] }, "x"), 6);
    assert.deepEqual((await inStore(folder, askedTailoring(application)))?.patches, revised);
  }));

void test("comments with nothing waiting, or on a change that is not there, keep no message", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    const wrong = [
      { comments: [{ index: 2, text: "Shorter" }], dropped: [] },
      { comments: [...COMMENTS, ...COMMENTS], dropped: [] },
      { comments: COMMENTS, dropped: [2] },
    ];
    for (const ask of wrong)
      assert.ok(
        (await failure(folder, askForChanges(application, ask, MESSAGE))) instanceof NoSuchChange,
        JSON.stringify(ask),
      );
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await inStore(folder, approveTailoring(application, [0], "resume.pdf"), 3);
    const none = await failure(folder, askForChanges(application, ASK, MESSAGE));
    assert.ok(none instanceof NoTailoringWaiting);
    assert.deepEqual(await inStore(folder, messagesOf(application)), []);
  }));

void test("comments on an application the person moved out of work leave the move as it is", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    await inStore(folder, moveApplication(application, "archived"), 3);
    await inStore(folder, askForChanges(application, ASK, MESSAGE), 4);
    assert.equal(await inStore(folder, statusOf(application)), "archived");
    const events = (await inStore(folder, runsOf(application))).flatMap((found) => found.events);
    assert.deepEqual(events.at(-1), {
      kind: "tailorAsked",
      ...ASK,
      at: new Date(NOW + 4 * MINUTE).toISOString(),
    });
  }));

void test("comments no turn answered stay with the ones sent after them", () =>
  inFolder(async (folder) => {
    const { application, role } = await waiting(folder);
    const ask = (comments: { index: number; text: string }[], dropped: number[], minute: number) =>
      inStore(folder, askForChanges(application, { comments, dropped }, "x"), minute);
    const asked = () => inStore(folder, askedTailoring(application));
    await ask([{ index: 0, text: "Shorter" }], [], 3);
    await ask([{ index: 1, text: "Keep it" }], [1], 4);
    assert.deepEqual(await asked(), {
      patches: PATCHES(role),
      comments: [
        { index: 0, text: "Shorter" },
        { index: 1, text: "Keep it" },
      ],
      dropped: [1],
    });
    // The latest comment on a change stands, and one the person turned off since asks for nothing.
    await ask([{ index: 1, text: "Name the map" }], [0, 1], 5);
    assert.deepEqual((await asked())?.comments, [{ index: 1, text: "Name the map" }]);
    await inStore(
      folder,
      keepTailoring(await inStore(folder, startRun(application, "codex"), 6), PATCHES(role)),
      7,
    );
    await ask([{ index: 0, text: "Longer" }], [], 8);
    assert.deepEqual((await asked())?.comments, [{ index: 0, text: "Longer" }]);
  }));

void test("changes whose comments no turn answered are marked as waiting on the person, and others are left", () =>
  inFolder(async (folder) => {
    const { application } = await waiting(folder);
    const status = () => inStore(folder, statusOf(application));
    await inStore(folder, markAsked(application, "in_progress"), 3);
    assert.equal(await status(), "needs_you");
    await inStore(folder, askForChanges(application, ASK, MESSAGE), 3);
    await inStore(folder, markAsked(application, "needs_you"), 4);
    assert.equal(await status(), "needs_you");
    await inStore(folder, markAsked(application, "in_progress"), 5);
    assert.equal(await status(), "in_progress");
    await inStore(folder, moveApplication(application, "archived"), 6);
    await inStore(folder, markAsked(application, "needs_you"), 7);
    assert.equal(await status(), "archived");
  }));
