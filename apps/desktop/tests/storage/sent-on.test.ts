// A message the agent of one application wrote for the agent of another (ARCHITECTURE §3.6): one card
// at a time, a no that holds, and nothing kept there before the person's yes.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { endTurn } from "@applycalm/core/approvals";
import { deleteApplication } from "@applycalm/core/delete";
import { listKin } from "@applycalm/core/forks";
import { keepSteered } from "@applycalm/core/message-steer";
import { keepMessage, messagesOf, takeMessages } from "@applycalm/core/messages";
import { runsOf, startRun } from "@applycalm/core/runs";
import { renameApplication } from "@applycalm/core/threads";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Queued, QueuedWords } from "@applycalm/harness-bridge/tools/threads";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { approvals } from "../../src/main/job-approvals.ts";
import type { JobRunOptions } from "../../src/main/job-run.ts";
import { knownNames } from "../../src/main/looked-names.ts";
import { passes } from "../../src/main/passes-on.ts";
import { turnProposals } from "../../src/main/proposed-jobs.ts";
import { MOST_SENT, turnMessages } from "../../src/main/sent-on.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };
// Made-up data only (AGENTS.md, rule 8).
const NOTICE = "The notice period is two months now.";
const job = (company: string) => ({
  company,
  roleTitle: "Designer",
  location: null,
  sourceUrl: `https://${company.toLowerCase()}.example/jobs/7`,
  status: "in_progress" as const,
});

/** A turn on a real workspace beside another application, whose cards the test answers. */
async function realTurn(workspace: Workspace, folder: string) {
  const { application, options } = await setup(workspace, folder, () => fakeHarness([]));
  const to = await workspace(addApplication(job("Harbor")));
  const run = await workspace(startRun(application, "codex"));
  const failed: unknown[] = [];
  const passed: (readonly [number, boolean])[] = [];
  let shows = Promise.withResolvers<void>();
  const running: JobRunOptions = {
    ...options,
    takeFailed: (error: unknown) => failed.push(error),
    changed: () => {
      if (live.waitingApprovals(application).length > 0) shows.resolve();
    },
  };
  const live = approvals(running);
  passes.serve(async (id, keep) => {
    passed.push([id, await keep()]);
  });
  const ended = new AbortController();
  const turn = { application, run, ended: ended.signal };
  const waits = { holdMs: 10_000, awayMs: 10_000, gate: { taken: false } };
  const services = { options: running, approvals: live };
  const queue = turnMessages(services, turn, waits);
  const propose = turnProposals(services, turn, () => false, waits);
  const send = (message: QueuedWords) => queue(message, new AbortController().signal);
  /** Sends `message`, and answers its card once it shows. */
  const answered = async (message: QueuedWords, allowed: boolean): Promise<Queued> => {
    shows = Promise.withResolvers();
    const came = send(message);
    await shows.promise;
    const [waiting] = live.waitingApprovals(application);
    assert.ok(waiting);
    await live.answerApproval(application, { run, number: waiting.number, allowed });
    return came;
  };
  const card = () => shows.promise;
  const nextCard = () => {
    shows = Promise.withResolvers();
    return shows.promise;
  };
  const at = { application, to, run, live, failed, passed, ended, options: running };
  return { ...at, propose, send, answered, card, nextCard };
}

const saidNo = (came: Queued, words: RegExp) => {
  assert.ok(came.status === "no");
  assert.match(came.message, words);
};
const eventsOf = async (workspace: Workspace, application: number) =>
  (await workspace(runsOf(application))).flatMap(({ events }) => events);

void test(
  "a yes keeps the message in the other application, which shows whose words they are",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const at = await realTurn(workspace, folder);
      const { application, to, run, live, card } = at;
      const message = { to, text: NOTICE };
      const came = at.send(message);
      await card();
      const [waiting] = live.waitingApprovals(application);
      assert.deepEqual(waiting?.ask, {
        kind: "message",
        to,
        company: "Harbor",
        role: "Designer",
        text: NOTICE,
      });
      assert.deepEqual(await workspace(messagesOf(to)), []);
      const yes = { run, number: waiting.number, allowed: true };
      assert.equal(await live.answerApproval(application, yes), true);
      assert.deepEqual(await came, { status: "queued" });
      assert.deepEqual(at.passed, [[to, true]]);
      const [kept] = await workspace(messagesOf(to));
      assert.deepEqual([kept?.text, kept?.by], [NOTICE, application]);

      const [shown] = (await workspace(storedJob(to))).messages;
      assert.deepEqual(shown?.writer, { id: application, company: null, role: null });
      const { events = [] } = (await workspace(storedJob(application))).runs[0] ?? {};
      const [asked] = events;
      assert.ok(asked?.kind === "approval");
      assert.deepEqual(asked.named, { id: to, company: "Harbor", role: "Designer" });
      assert.ok(!JSON.stringify(await eventsOf(workspace, application)).includes(NOTICE));
      // Sent once, however often the agent sends it.
      assert.deepEqual(await at.send(message), { status: "queued" });
      assert.equal((await workspace(messagesOf(to))).length, 1);

      await workspace(deleteApplication(folder, application, join(folder, "aside")));
      const [left] = (await workspace(storedJob(to))).messages;
      assert.deepEqual([left?.by, left?.writer], [0, undefined]);
    }),
);

void test(
  "a no holds for that application, however the message reads, until the person writes again",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const at = await realTurn(workspace, folder);
      const { to, run, application } = at;
      saidNo(await at.answered({ to, text: NOTICE }, false), /said no/);
      saidNo(await at.send({ to, text: "Two months' notice from now on." }), /said no/);
      assert.deepEqual(await workspace(messagesOf(to)), []);
      // Words another agent wrote are none of the person's.
      const steers = async (by?: number) => {
        const text = `Steered by ${String(by)}`;
        const message = await workspace(keepMessage(application, { text, by }));
        const sent = (await workspace(messagesOf(application))).at(-1);
        assert.ok(sent);
        const of = { message, sentAt: sent.sentAt, text, run, said: 0, at: Date.now() };
        assert.equal(await workspace(keepSteered(application, of)), true);
      };
      await steers(to);
      saidNo(await at.send({ to, text: NOTICE }), /said no/);
      await steers();
      assert.deepEqual(await at.answered({ to, text: NOTICE }, true), { status: "queued" });
    }),
);

void test("a no holds in the next turn too, until the person writes there again", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const at = await realTurn(workspace, folder);
    const { to, application, live, options } = at;
    saidNo(await at.answered({ to, text: NOTICE }, false), /said no/);
    /** The messages of the next turn, which reads what the person wrote meanwhile. */
    const nextTurn = async (before: number) => {
      await workspace(endTurn(before, "ended"));
      const run = await workspace(startRun(application, "codex"));
      await workspace(takeMessages(application));
      const turn = { application, run, ended: new AbortController().signal };
      const waits = { holdMs: 10_000, awayMs: 10_000, gate: { taken: false } };
      const queue = turnMessages({ options, approvals: live }, turn, waits);
      return { run, send: () => queue({ to, text: NOTICE }, new AbortController().signal) };
    };
    const second = await nextTurn(at.run);
    saidNo(await second.send(), /said no/);
    assert.deepEqual(live.waitingApprovals(application), []);
    await workspace(keepMessage(application, "Tell the other one after all."));
    const third = await nextTurn(second.run);
    const shown = at.nextCard();
    const came = third.send();
    await shown;
    await live.answerApproval(application, { run: third.run, number: 1, allowed: true });
    assert.deepEqual(await came, { status: "queued" });
  }),
);

void test(
  "another message waits for the first one's answer, and a turn sends a limited number",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const at = await realTurn(workspace, folder);
      const { to, live, application, run } = at;
      const first = at.send({ to, text: NOTICE });
      await at.card();
      saidNo(await at.send({ to, text: "Another one." }), /still waits/);
      assert.equal(live.waitingApprovals(application).length, 1);
      await live.answerApproval(application, { run, number: 1, allowed: true });
      await first;
      for (let more = 1; more < MOST_SENT; more += 1)
        await at.answered({ to, text: `Message ${String(more)}` }, true);
      saidNo(await at.send({ to, text: "One more." }), /which is the most/);
      assert.equal((await workspace(messagesOf(to))).length, MOST_SENT);
    }),
);

void test("a new application and a message never ask at once, whichever comes first", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const at = await realTurn(workspace, folder);
    const { to, live, application, run } = at;
    const still = new AbortController().signal;
    const grid = { company: "Birch Mill", role: "Engineer" };
    const sent = at.send({ to, text: NOTICE });
    await at.card();
    const waits = await at.propose(grid, still);
    assert.ok(waits.status === "no");
    assert.match(waits.message, /still waits/);
    assert.equal(live.waitingApprovals(application).length, 1);
    await live.answerApproval(application, { run, number: 1, allowed: false });
    await sent;

    const shown = at.nextCard();
    const added = at.propose(grid, still);
    await shown;
    const other = await workspace(addApplication(job("Lumen")));
    saidNo(await at.send({ to: other, text: NOTICE }), /still waits/);
    assert.equal(live.waitingApprovals(application).length, 1);
    await live.answerApproval(application, { run, number: 2, allowed: false });
    await added;
    assert.deepEqual(await at.answered({ to: other, text: NOTICE }, true), { status: "queued" });
  }),
);

void test("the card goes with the application it names once that is deleted", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const at = await realTurn(workspace, folder);
    const { to, live, application } = at;
    const came = at.send({ to, text: NOTICE });
    await at.card();
    live.applicationGone(application);
    assert.equal(live.waitingApprovals(application).length, 1, "it names another application");
    live.applicationGone(to);
    assert.deepEqual(live.waitingApprovals(application), []);
    saidNo(await came, /no answer/);
  }),
);

void test("no card opens for an application deleted while it was made ready", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { to, application, run, live, options, ended } = await realTurn(workspace, folder);
    const askingToSend: typeof live.askingToSend = (turn) => async (ask, gone, send) => {
      // The card has its names by now, and nothing holds it yet.
      await workspace(deleteApplication(folder, to, join(folder, "aside")));
      live.applicationGone(to);
      return live.askingToSend(turn)(ask, gone, send);
    };
    const queue = turnMessages(
      { options, approvals: { ...live, askingToSend } },
      { application, run, ended: ended.signal },
      { holdMs: 10_000, awayMs: 10_000, gate: { taken: false } },
    );
    saidNo(await queue({ to, text: NOTICE }, new AbortController().signal), /no answer/);
    assert.deepEqual(live.waitingApprovals(application), []);
  }),
);

void test("a copy is named as the person's list has it", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const at = await realTurn(workspace, folder);
    const { to, live, application } = at;
    const first = await workspace(addApplication(job("Harbor")));
    await workspace(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) =>
          sql`INSERT INTO forks (application_id, family) VALUES (${first}, ${first}), (${to}, ${first})`,
      ),
    );
    await workspace(renameApplication(to, "Designer (2)"));
    // The one it was copied from keeps its role there, whatever the person calls it.
    await workspace(renameApplication(first, "The first one"));
    const names = knownNames(await workspace(listApplications), await workspace(listKin));
    assert.equal(names.get(first)?.role, "Designer");
    const came = at.send({ to, text: NOTICE });
    await at.card();
    const [waiting] = live.waitingApprovals(application);
    assert.ok(waiting?.ask.kind === "message");
    assert.equal(waiting.ask.role, "Designer (2)");
    await live.answerApproval(application, { run: at.run, number: 1, allowed: true });
    await came;
    const { events = [] } = (await workspace(storedJob(application))).runs[0] ?? {};
    const [asked] = events;
    assert.ok(asked?.kind === "approval");
    assert.deepEqual(asked.named, { id: to, company: "Harbor", role: "Designer (2)" });
  }),
);

void test(
  "an application out of work gets no card, and one that leaves it meanwhile no message",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const at = await realTurn(workspace, folder);
      const { to, live, application, run } = at;
      const away = await workspace(addApplication(job("Lumen")));
      await workspace(moveApplication(away, "archived"));
      saidNo(await at.send({ to: away, text: NOTICE }), /not at work/);
      assert.deepEqual(await eventsOf(workspace, application), []);

      const came = at.send({ to, text: NOTICE });
      await at.card();
      await workspace(moveApplication(to, "archived"));
      assert.equal(
        await live.answerApproval(application, { run, number: 1, allowed: true }),
        false,
      );
      saidNo(await came, /could not send/);
      assert.deepEqual(await workspace(messagesOf(to)), []);
      assert.deepEqual(at.failed, [], "the person moved it, which is no failure of ApplyCalm");
    }),
);

void test(
  "a message that can't be kept is told to both, and the turn's end takes the card back",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const at = await realTurn(workspace, folder);
      const { to, live, application, ended } = at;
      await workspace(
        Effect.flatMap(
          SqlClient.SqlClient,
          (sql) => sql`
          CREATE TRIGGER full BEFORE INSERT ON messages
          BEGIN SELECT RAISE(ABORT, 'no room'); END
        `,
        ),
      );
      saidNo(await at.answered({ to, text: NOTICE }, true), /could not send/);
      assert.equal(at.failed.length, 1);
      const answers = (await eventsOf(workspace, application)).flatMap((event) =>
        event.kind === "approvalAnswer" ? [event.answer] : [],
      );
      assert.deepEqual(answers, ["overtaken"]);
      const other = await workspace(addApplication(job("Lumen")));
      const shown = at.nextCard();
      const came = at.send({ to: other, text: NOTICE });
      await shown;
      ended.abort();
      assert.equal((await came).status, "no");
      assert.deepEqual(live.waitingApprovals(application), []);
    }),
);
