// What the agent of an application suggests of copies (ARCHITECTURE §3.6): a card for each, a copy or
// a CV in the original only after the person's yes, and a no that holds.
import assert from "node:assert/strict";
import { test } from "node:test";
import { endTurn } from "@applycalm/core/approvals";
import { bringBack, broughtTo } from "@applycalm/core/bring-back";
import { familyOf } from "@applycalm/core/fork-hold";
import { forkApplication } from "@applycalm/core/forks";
import { keepSteered } from "@applycalm/core/message-steer";
import { keepMessage, messagesOf } from "@applycalm/core/messages";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { runsOf, startRun } from "@applycalm/core/runs";
import { approveTailoring, waitingTailoring } from "@applycalm/core/tailor";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Copied, CopyAction } from "@applycalm/harness-bridge/tools/threads";
import { approvals } from "../../src/main/job-approvals.ts";
import type { JobRunOptions } from "../../src/main/job-run.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import { turnCopies } from "../../src/main/suggested-copies.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };

/** A turn of `application`, whose cards the test answers. */
async function turnOf(workspace: Workspace, folder: string, application: number) {
  const { options } = await setup(workspace, folder, () => fakeHarness([]));
  const run = await workspace(startRun(application, "codex"));
  const [failed, changed, copied]: [unknown[], number[], number[]] = [[], [], []];
  const going = new Set<number>();
  let shows = Promise.withResolvers<void>();
  const running: JobRunOptions = {
    ...options,
    folder,
    takeFailed: (error: unknown) => failed.push(error),
    changed: (id) => {
      changed.push(id);
      if (live.waitingApprovals(application).length > 0) shows.resolve();
    },
    copies: (copying, from) => {
      copied.push(from);
      return workspace(copying);
    },
  };
  const live = approvals(running);
  const ended = new AbortController();
  const runs = {
    options: running,
    approvals: live,
    working: new Map(),
    driven: new Map(),
    going: { goingOn: (id: number) => going.has(id) },
  };
  const waits = { holdMs: 10_000, awayMs: 10_000, gate: { taken: false } };
  const suggest = turnCopies(runs, { application, run, ended: ended.signal }, waits);
  const send = (action: CopyAction) => suggest(action, new AbortController().signal);
  /** Suggests `action`, and answers its card once it shows, with `between` done before that. */
  const answered = async (
    action: CopyAction,
    allowed: boolean,
    between: () => Promise<void> = async () => {},
  ): Promise<Copied> => {
    shows = Promise.withResolvers();
    const came = send(action);
    await shows.promise;
    await between();
    const [waiting] = live.waitingApprovals(application);
    assert.ok(waiting);
    await live.answerApproval(application, { run, number: waiting.number, allowed });
    return came;
  };
  const card = () => shows.promise;
  return { run, live, failed, changed, copied, going, send, answered, card };
}

const saidNo = (came: Copied, words: RegExp) => {
  assert.ok(came.status === "no", JSON.stringify(came));
  assert.match(came.message, words);
};
const copiesOf = async (workspace: Workspace, first: number) =>
  (await workspace(familyOf(first))).flatMap(({ id, cameFrom }) =>
    cameFrom === first ? [id] : [],
  );

void test("a yes makes the copy, once a turn, and the feed names it by its own name", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const first = await approvedFill(workspace, folder, [ORCHARD]);
    const at = await turnOf(workspace, folder, first);
    const came = await at.answered("copy", true, async () => {
      assert.deepEqual(
        at.live.waitingApprovals(first).map(({ ask }) => ask),
        [{ kind: "copy" }],
      );
      assert.deepEqual(await copiesOf(workspace, first), []);
    });
    assert.ok(came.status === "copied");
    assert.deepEqual(await copiesOf(workspace, first), [came.threadId]);
    assert.deepEqual(at.copied, [first]);
    assert.ok(at.changed.includes(came.threadId));
    const events = (await workspace(storedJob(first))).runs.flatMap((run) => run.events);
    const answer = events.findLast(({ kind }) => kind === "approvalAnswer");
    assert.ok(answer?.kind === "approvalAnswer");
    const named = { id: came.threadId, company: "Orchard Lane", role: "Support Engineer (2)" };
    assert.deepEqual(answer.named, named);

    assert.deepEqual(await at.send("copy"), came);
    assert.equal((await copiesOf(workspace, first)).length, 1);
    assert.deepEqual(at.failed, []);
  }),
);

void test("a no holds until the person writes again, in the next turn too", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const first = await approvedFill(workspace, folder, [ORCHARD]);
    const at = await turnOf(workspace, folder, first);
    saidNo(await at.answered("copy", false), /said no to a copy/);
    saidNo(await at.send("copy"), /said no to a copy/);
    await workspace(endTurn(at.run, "ended"));
    const next = await turnOf(workspace, folder, first);
    saidNo(await next.send("copy"), /said no to a copy/);
    assert.deepEqual(next.live.waitingApprovals(first), []);
    const text = "Make me a copy after all.";
    const message = await workspace(keepMessage(first, { text }));
    const sent = (await workspace(messagesOf(first))).at(-1);
    assert.ok(sent);
    const of = { message, sentAt: sent.sentAt, text, run: next.run, said: 0, at: Date.now() };
    assert.equal(await workspace(keepSteered(first, of)), true);
    assert.equal((await next.answered("copy", true)).status, "copied");
    assert.equal((await copiesOf(workspace, first)).length, 1);
  }),
);

void test("no card opens for what can't be done, and the agent hears why", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const first = await approvedFill(workspace, folder, [ORCHARD]);
    const at = await turnOf(workspace, folder, first);
    saidNo(await at.send("use_in_original"), /no original/);
    const made = await workspace(forkApplication(folder, first));
    const copy = await turnOf(workspace, folder, made);
    saidNo(await copy.send("use_in_original"), /approve it here first/);
    await workspace(keepPostingAnswer(first, "closed"));
    saidNo(await at.send("copy"), /posting closed/);
    const fresh = await setup(workspace, folder, () => fakeHarness([]));
    const early = await turnOf(workspace, folder, fresh.application);
    saidNo(await early.send("copy"), /once its CV is proposed/);
    const turns = [
      [at, first],
      [copy, made],
      [early, fresh.application],
    ] as const;
    for (const [{ live }, of] of turns) assert.deepEqual(live.waitingApprovals(of), []);
  }),
);

/** An application and its copy, whose CV the person approved, with a turn of the copy at work. */
async function approvedCopy(workspace: Workspace, folder: string) {
  const first = await approvedFill(workspace, folder, [ORCHARD]);
  const made = await workspace(forkApplication(folder, first));
  await workspace(approveTailoring(made, [], "resume.pdf"));
  return { first, made, at: await turnOf(workspace, folder, made) };
}

void test("a yes puts the CV before the person in the original, which the card names", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { first, made, at } = await approvedCopy(workspace, folder);
    const came = await at.answered("use_in_original", true, async () => {
      const [waiting] = at.live.waitingApprovals(made);
      const names = { company: "Orchard Lane", role: "Support Engineer" };
      assert.deepEqual(waiting?.ask, { kind: "cvBack", to: first, ...names });
      assert.equal(await workspace(waitingTailoring(first)), undefined);
    });
    assert.deepEqual(came, { status: "inOriginal", threadId: first });
    assert.notEqual(await workspace(waitingTailoring(first)), undefined);
    assert.ok(at.changed.includes(first));
    const asked = (await workspace(runsOf(made))).flatMap(({ events }) => events).at(-2);
    assert.ok(asked?.kind === "approval");
    assert.deepEqual([asked.asks, asked.to], ["cvBack", first]);
    assert.deepEqual(at.failed, []);
  }),
);

void test("a yes that comes after the original went to work changes nothing there", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { first, at } = await approvedCopy(workspace, folder);
    const came = await at.answered("use_in_original", true, async () => {
      at.going.add(first);
    });
    saidNo(came, /could not use this CV/);
    assert.equal(await workspace(waitingTailoring(first)), undefined);
    assert.deepEqual(at.failed, [], "the person did that, so it is no failure");
  }),
);

void test("a yes takes the place of no CV that came to the original meanwhile", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { first, at } = await approvedCopy(workspace, folder);
    const other = await workspace(forkApplication(folder, first));
    await workspace(approveTailoring(other, [], "resume.pdf"));
    const came = await at.answered("use_in_original", true, async () => {
      await workspace(bringBack(other));
    });
    saidNo(came, /could not use this CV/);
    const waits = await workspace(broughtTo(first, await workspace(runsOf(first))));
    assert.equal(waits?.fork, other);
    assert.deepEqual(at.failed, []);
    saidNo(await at.send("use_in_original"), /could not use this CV/);
  }),
);

void test("the card goes once the person deletes the original", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { first, made, at } = await approvedCopy(workspace, folder);
    const came = at.send("use_in_original");
    await at.card();
    assert.equal(at.live.waitingApprovals(made).length, 1);
    at.live.applicationGone(first);
    saidNo(await came, /no answer/);
  }),
);
