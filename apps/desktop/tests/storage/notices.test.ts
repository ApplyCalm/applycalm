// What the desktop notifications tell of, on a real workspace, with a banner the test keeps.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerApproval, askApproval } from "@applycalm/core/approvals";
import { agreeTo } from "@applycalm/core/helper-asks";
import { startHelperRun } from "@applycalm/core/helpers";
import { leaveLine } from "@applycalm/core/leave-line";
import { tabWithPerson } from "@applycalm/core/resume";
import { endRun, startRun } from "@applycalm/core/runs";
import { setSettled } from "@applycalm/core/settle";
import { listThreadStates, setSnoozed } from "@applycalm/core/threads";
import { joinLine } from "@applycalm/core/waiting-line";
import type { NoticeMode } from "../../src/shared/settings.ts";
import { testFolder } from "./folder.ts";
import { asksSite, deskOf, desksIn, HOST, job } from "./notice-desk.ts";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";

const desk = desksIn(testFolder("notices"));

void test("a card is told of once, its press opens the application, and its answer closes it", () =>
  desk("once", async (at) => {
    const { application } = await asksSite(at, "one");
    await at.kept.changed(application);
    await at.kept.changed(application);
    assert.deepEqual(at.state.told, [
      { application, kind: "site", sound: false, role: null, company: null },
    ]);
    at.press(application);
    assert.deepEqual(at.state.opened, [application]);
    const second = await asksSite(at, "two");
    await at.kept.changed(second.application);
    at.state.closed.length = 0;
    const answer = { domain: HOST, confirmed: true };
    await at.workspace(answerCard(second.application, answer));
    await at.kept.changed(second.application);
    assert.deepEqual(at.state.closed, [second.application]);
    assert.equal(at.state.told.length, 2);
    assert.deepEqual(at.state.failures, []);
  }));

void test("a site to confirm that is a job board's is told of as no employer's", () =>
  desk("board", async (at) => {
    const { application } = await asksSite(at, "one", "board_form");
    await at.kept.changed(application);
    assert.deepEqual(
      at.state.told.map(({ kind, otherSite }) => [kind, otherSite]),
      [["site", true]],
    );
  }));

void test("an application the agent suggests is told of as a suggestion, and a command is not", () =>
  desk("suggestion", async (at) => {
    for (const [slug, ask] of [
      ["one", { asks: "application", job: { company: "Harbor Grid", role: "Designer" } }],
      ["two", { asks: "command" }],
    ] as const) {
      const application = await at.workspace(job(slug));
      const run = await at.workspace(startRun(application, "codex"));
      await at.workspace(askApproval(run, ask));
      await at.kept.changed(application);
      await at.together();
    }
    assert.deepEqual(
      at.state.told.map(({ kind, suggestion }) => [kind, suggestion]),
      [
        ["approval", true],
        ["approval", undefined],
      ],
    );
  }));

void test("a helper that waits for a yes is told of once, and the yes closes it", () =>
  desk("helper", async (at) => {
    const application = await at.workspace(job("one"));
    const run = await at.workspace(startRun(application, "codex"));
    const asks = { harness: "claude", task: "Check the gaps.", asks: "claude" };
    const { id } = await at.workspace(startHelperRun(run, asks));
    await at.kept.changed(application);
    await at.kept.changed(application);
    assert.deepEqual(
      at.state.told.map(({ kind }) => kind),
      ["helper"],
    );
    await at.workspace(agreeTo(application, id));
    await at.kept.changed(application);
    assert.deepEqual([at.state.closed, at.state.told.length], [[application], 1]);
  }));

void test("a request's banner goes with its answer, though a helper told of before still waits", () =>
  desk("both", async (at) => {
    const application = await at.workspace(job("one"));
    const run = await at.workspace(startRun(application, "codex"));
    const asks = { harness: "claude", task: "Check the gaps.", asks: "claude" };
    const { id } = await at.workspace(startHelperRun(run, asks));
    await at.kept.changed(application);
    const number = await at.workspace(askApproval(run, { asks: "command" }));
    await at.kept.changed(application);
    assert.deepEqual(
      at.state.told.map(({ kind }) => kind),
      ["helper", "approval"],
    );
    at.state.closed.length = 0;
    await at.workspace(answerApproval(run, number, "allowed"));
    await at.kept.changed(application);
    assert.deepEqual([at.state.closed, at.state.told.length], [[application], 2]);
    await at.workspace(agreeTo(application, id));
    await at.kept.changed(application);
    assert.equal(at.state.told.length, 2);
    assert.deepEqual(at.state.failures, []);
  }));

void test("what waited as the app started is not told of, and what fails later is", () =>
  desk("start", async (at) => {
    const { application, run } = await asksSite(at, "one");
    await at.kept.prime([application]);
    await at.kept.changed(application);
    assert.deepEqual(at.state.told, []);
    await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
    await at.workspace(endRun(run, "failed", { kind: "ended", reason: "stopped" }));
    await at.kept.changed(application);
    assert.deepEqual(
      at.state.told.map(({ kind }) => kind),
      ["failed"],
    );
  }));

void test("a notice of a failure goes once its retry waits in the line, and comes back for nobody", () =>
  desk("line", async (at) => {
    const { application, run } = await asksSite(at, "one");
    await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
    await at.workspace(endRun(run, "failed", { kind: "ended", reason: "stopped" }));
    await at.kept.changed(application);
    assert.deepEqual([at.state.told.length, at.state.closed], [1, []]);
    await at.workspace(joinLine(application, {}));
    await at.kept.changed(application);
    assert.deepEqual([at.state.told.length, at.state.closed], [1, [application]]);
    // The person took it out of the line, also after a start of the app that found it there.
    const later = deskOf(at.workspace);
    await later.kept.prime([application]);
    await at.workspace(leaveLine(application));
    for (const { kept } of [at, later]) await kept.changed(application);
    assert.deepEqual([at.state.told.length, later.state.told], [1, []]);
  }));

void test("a next step is told of once it stood still, and never between two turns", () =>
  desk("next", async (at) => {
    const { application, run } = await asksSite(at, "one");
    await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
    await at.workspace(endRun(run, "ended"));
    at.state.busy.add(application);
    await at.kept.changed(application);
    await at.moment();
    assert.deepEqual(at.state.told, []);
    // Its turn began and led to another step, which the app starts within the moment.
    const second = await at.workspace(startRun(application, "codex"));
    await at.kept.changed(application);
    await at.moment();
    assert.equal(at.state.moments.length, 0);
    await at.workspace(endRun(second, "ended"));
    at.state.busy.clear();
    await at.kept.changed(application);
    assert.deepEqual(at.state.told, []);
    await at.moment();
    await at.kept.changed(application);
    const kinds = at.state.told.map(({ kind }) => kind);
    assert.deepEqual([kinds, at.state.moments.length], [["next"], 0]);
    // The person pressed Continue.
    at.state.busy.add(application);
    await at.kept.changed(application);
    assert.deepEqual(at.state.closed, [application]);
    assert.deepEqual(at.state.failures, []);
  }));

void test("a form whose page the person took is not told of", () =>
  desk("theirs", async (at) => {
    const { application, run } = await asksSite(at, "one");
    await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
    await at.workspace(tabWithPerson(application));
    await at.workspace(endRun(run, "ended"));
    await at.kept.changed(application);
    await at.moment();
    assert.deepEqual(at.state.told, []);
    assert.deepEqual(at.state.failures, []);
  }));

void test("a form a refused button left the person is told of once, until they use its page", () =>
  desk("refused", async (at) => {
    const { application, run } = await asksSite(at, "one");
    await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
    await at.workspace(tabWithPerson(application));
    at.state.page = "refused";
    await at.workspace(endRun(run, "ended"));
    await at.kept.changed(application);
    assert.deepEqual(at.state.told, []);
    await at.moment();
    await at.kept.changed(application);
    assert.deepEqual(
      at.state.told.map(({ kind }) => kind),
      ["form"],
    );
    at.state.page = "taken";
    await at.kept.changed(application);
    assert.deepEqual(at.state.closed, [application]);
    assert.equal(at.state.told.length, 1);
    assert.deepEqual(at.state.failures, []);
  }));

void test("a next step that waited as the app started is not told of", () =>
  desk("next-start", async (at) => {
    const { application, run } = await asksSite(at, "one");
    await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
    await at.workspace(endRun(run, "ended"));
    await at.kept.prime([application]);
    await at.kept.changed(application);
    await at.moment();
    assert.deepEqual(at.state.told, []);
  }));

// The reads of one check: what waits, whether it wakes the application, and its name.
void test("a check that fails after 2 reads tells of the card a moment later", () =>
  desk("again", async (at) => {
    const { application } = await asksSite(at, "one");
    Object.assign(at.state, { fine: 2, broken: 1 });
    await at.kept.changed(application);
    assert.deepEqual([at.state.told, at.state.failures], [[], []]);
    await at.again();
    assert.deepEqual(
      at.state.told.map(({ kind }) => kind),
      ["site"],
    );
    assert.deepEqual(at.state.failures, []);
  }));

void test("checks that keep failing are reported once, and the next change is looked at", () =>
  desk("broken", async (at) => {
    const { application } = await asksSite(at, "one");
    at.state.broken = 3;
    await at.kept.changed(application);
    await at.kept.changed(application);
    assert.deepEqual(at.state.failures, []);
    await at.again();
    assert.equal(at.state.failures.length, 1);
    await at.kept.changed(application);
    assert.equal(at.state.told.length, 1);
    assert.deepEqual([at.state.failures.length, at.state.waiting.length], [1, 0]);
  }));

const REST = {
  asleep: (id: number) => setSnoozed(id, "2100-01-01T09:00:00.000Z"),
  settled: (id: number) => setSettled(id, true),
} as const;
for (const [name, rest] of Object.entries(REST))
  void test(`an application ${name} comes back for a new card, and stays for the one it had`, () =>
    desk(`wakes-${name}`, async (at) => {
      // Notifications off and the app in front change nothing: the sidebar still shows it.
      Object.assign(at.state, { mode: "off", inFront: true });
      const { application, run } = await asksSite(at, "one");
      await at.kept.changed(application);
      await at.workspace(rest(application));
      await at.kept.changed(application);
      assert.deepEqual(at.state.woken, []);
      await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
      await at.workspace(endRun(run, "failed", { kind: "ended", reason: "stopped" }));
      await at.kept.changed(application);
      assert.deepEqual(at.state.woken, [application]);
      const [state] = await at.workspace(listThreadStates);
      assert.equal(state?.snoozedUntil, null);
      assert.equal(state?.settledAt, null);
      assert.deepEqual(at.state.failures, []);
    }));

const MODES: readonly (readonly [NoticeMode, boolean, number, readonly boolean[]])[] = [
  ["off", false, 0, []],
  ["sound", false, 1, []],
  ["both", false, 0, [true]],
  ["banner", true, 0, []],
  ["both", true, 1, []],
];
for (const [mode, inFront, beeps, sounds] of MODES)
  void test(`with ${mode} chosen and the window ${inFront ? "in front" : "behind"}`, () =>
    desk(`${mode}-${String(inFront)}`, async (at) => {
      Object.assign(at.state, { mode, inFront });
      const { application } = await asksSite(at, "one");
      await at.kept.changed(application);
      assert.equal(at.state.beeps, beeps);
      assert.deepEqual(
        at.state.told.map(({ sound }) => sound),
        sounds,
      );
    }));
