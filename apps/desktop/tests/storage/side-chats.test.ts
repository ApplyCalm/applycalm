// The side chat beside an application's turns (ARCHITECTURE §3.7). Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteApplication } from "@applycalm/core/delete";
import { helpersOf } from "@applycalm/core/helpers";
import { queuedMessages } from "@applycalm/core/messages";
import { runsOf } from "@applycalm/core/runs";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { JOB, LINK } from "./approved-fill.ts";
import { emptyServer } from "./job-run-setup.ts";
import { besideIn, onSite, takeBack } from "./side-chat-setup.ts";

const PAY = "Does the posting name the pay?";
const OPUS = { agent: { cli: "claude", model: "claude/opus" }, to: "claude" } as const;

const cue = () => Promise.withResolvers<void>();

void test("a question is answered on the application's own agent, locked down, apart from its feed", () =>
  besideIn({ says: "It names no pay." }, async (at) => {
    assert.equal(await at.ask(PAY), "asked");
    await at.settled();
    assert.deepEqual(await at.chat(), [
      { state: "answered", why: null, answer: "It names no pay." },
    ]);
    assert.deepEqual(at.made, [{ ownSetup: false, picked: { home: undefined } }]);
    assert.deepEqual(await at.workspace(runsOf(at.application)), []);
    assert.deepEqual(await at.workspace(helpersOf(at.application)), []);
    assert.deepEqual(await at.workspace(queuedMessages(at.application)), []);
    // The feed, the notices and a paired phone hear nothing of it.
    assert.deepEqual(at.heard, { application: 0, side: 2 });
  }));

void test("another model answers when the notice named who receives the words, and only then", () =>
  besideIn({ says: "Yes." }, async (at) => {
    assert.equal(await at.ask(PAY, { ...OPUS, to: "codex:own" }), "changed");
    assert.equal(await at.ask(PAY, { to: "claude" }), "changed");
    assert.deepEqual(await at.chat(), []);
    assert.equal(await at.ask(PAY, OPUS), "asked");
    await at.settled();
    assert.deepEqual(at.made, [{ ownSetup: false, picked: { cliModel: "claude/opus" } }]);
  }));

void test("before the site is confirmed it is told no job text, CV or saved answer", () =>
  besideIn({ says: "I can't see the posting yet." }, async (at) => {
    await at.ask(PAY);
    await at.settled();
    const [turn] = at.turns;
    assert.ok(turn);
    assert.match(turn.task, /"detailsGiven":false/);
    assert.ok(turn.task.endsWith(PAY));
    for (const held of ['"job"', '"cv"', '"savedAnswers"']) assert.ok(!turn.task.includes(held));
  }));

void test("once it is, it is told the job, the CV and the answers an agent may have", () =>
  besideIn({ says: "Four weeks." }, async (at) => {
    await onSite(at);
    await at.ask("What notice did I save?");
    await at.settled();
    const [turn] = at.turns;
    assert.ok(turn);
    assert.match(turn.task, /"detailsGiven":true/);
    assert.ok(turn.task.includes(JOB.description));
    assert.ok(turn.task.includes("Support engineer who answers growers."));
    assert.ok(turn.task.includes('"What is your notice period?","answer":"Four weeks","language"'));
    // The passport number the person saved is in none of it.
    assert.ok(!turn.task.includes("X1234567"));
    // Its tools read. None writes, asks the person or reaches a page.
    assert.match(turn.prompt, /read-only/);
  }));

void test("a question reads the ones before it, and those told on a site taken back stay out", () =>
  besideIn({ says: "Four weeks." }, async (at) => {
    await at.ask("Who is the employer?");
    await at.settled();
    await onSite(at);
    await at.ask("What notice did I save?");
    await at.settled();
    await at.ask("Is that long?");
    await at.settled();
    assert.match(at.turns.at(-1)?.task ?? "", /What notice did I save\?.*Four weeks/s);
    await takeBack(at);
    await at.ask("And now?");
    await at.settled();
    const last = at.turns.at(-1)?.task ?? "";
    assert.ok(last.includes("Who is the employer?"));
    assert.ok(!last.includes("What notice did I save?"));
  }));

void test("a site taken back as the agent starts keeps what it gives from the agent", async () => {
  const [starting, up] = [cue(), cue()];
  const starts = () => {
    starting.resolve();
    return up.promise;
  };
  await besideIn({ starts, says: "Too late." }, async (at) => {
    await onSite(at);
    await at.ask(PAY);
    await starting.promise;
    await takeBack(at);
    up.resolve();
    await at.settled();
    assert.deepEqual(await at.chat(), [{ state: "failed", why: "siteTakenBack", answer: null }]);
  });
});

void test("the turn at work, its Stop and the side chat's own Stop leave each other alone", () =>
  besideIn({ waits: true }, async (at) => {
    const turn = at.jobs.turnThenFit({
      application: at.application,
      link: LINK,
      turn: jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" }),
      tools: emptyServer,
    });
    assert.equal(await at.ask(PAY), "asked");
    assert.equal(await at.ask("And the hours?"), "busy");
    await at.jobs.sideChats.stop(at.application);
    assert.deepEqual(await at.chat(), [{ state: "stopped", why: null, answer: null }]);
    assert.ok(at.jobs.working(at.application));
    await at.ask("And the hours?");
    await at.jobs.stop(at.application);
    await turn;
    assert.deepEqual(
      (await at.chat()).map(({ state }) => state),
      ["stopped", "working"],
    );
  }));

void test("a quit ends the question as cut off by it, and nothing is asked after", () =>
  besideIn({ waits: true }, async (at) => {
    await at.ask(PAY);
    await at.jobs.quit();
    assert.deepEqual(await at.chat(), [{ state: "appClosed", why: null, answer: null }]);
    assert.equal(await at.ask(PAY), "changed");
    assert.equal((await at.chat()).length, 1);
  }));

void test("a delete of the application waits for the question's end, and takes the chat with it", () =>
  besideIn({ waits: true }, async (at) => {
    await at.ask(PAY);
    await at.jobs.remove(at.application, async () => {
      assert.deepEqual(await at.chat(), [{ state: "stopped", why: null, answer: null }]);
      await at.workspace(deleteApplication(at.folder, at.application, `${at.folder}-aside`));
    });
    assert.deepEqual(await at.chat(), []);
    assert.equal(await at.ask(PAY).catch(() => "gone"), "gone");
  }));

void test("a deleted side chat stops its question, and the next one starts anew", () =>
  besideIn({ waits: true }, async (at) => {
    await at.ask(PAY);
    await at.jobs.sideChats.clear(at.application);
    assert.deepEqual(await at.chat(), []);
    assert.equal(await at.ask("And the hours?"), "asked");
    assert.ok(!at.turns.at(-1)?.task.includes(PAY));
  }));

const refuseEnds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse_end BEFORE UPDATE OF state ON side_questions
              BEGIN SELECT RAISE(ABORT, 'Cannot save the end'); END`;
});
const allowEnds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DROP TRIGGER refuse_end`;
});

void test("a question whose end could not be saved is ended by the next Stop", () =>
  besideIn({ says: "No." }, async (at) => {
    await at.workspace(refuseEnds);
    await at.ask(PAY);
    await assert.rejects(at.jobs.sideChats.stop(at.application));
    assert.deepEqual((await at.chat())[0]?.state, "working");
    assert.equal(at.unsaved.length, 1);
    assert.equal(await at.ask(PAY), "busy");
    await at.workspace(allowEnds);
    await at.jobs.sideChats.stop(at.application);
    assert.deepEqual((await at.chat())[0]?.state, "stopped");
    assert.equal(await at.ask(PAY), "asked");
  }));
