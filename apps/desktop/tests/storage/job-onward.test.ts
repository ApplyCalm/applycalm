// The turns after an application's first one, which can be on another website than that one
// (job-next.ts): they wait in the line while another agent is there. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { recordJob, statusOf } from "@applycalm/core/applications";
import { startFromWords } from "@applycalm/core/messages";
import { endRun, startRun } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import type { Asks, NextTurns } from "../../src/main/job-next.ts";
import { confirmedTurns, searchThenJob, turnThenFit } from "../../src/main/job-next.ts";
import type { AnyScope } from "../../src/main/job-run.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { addSupportCv, confirm, JOB } from "./approved-fill.ts";
import { job, LIMIT, lineOf, order } from "./job-line-setup.ts";
import { inWorkspace, words } from "./job-run-setup.ts";
import { nextOf } from "./told-turns.ts";

const FORM = "https://apply.orchard.example/map-designer";

const allowed = () => true;

/** The app with an agent at work on orchard.example, and what each start of the line was asked for. */
async function besideOrchard(workspace: Workspace, signal: AbortSignal) {
  const starts: { readonly application: number; readonly asks: Asks }[] = [];
  const app = lineOf(workspace, {
    places: () => 2,
    start: async ({ application }, asks) => void starts.push({ application, asks }),
  });
  const working = app.ask(await job(workspace, "Orchard"));
  const { end } = await app.nth(1, signal);
  /** Ends the turn at work there, and waits until the line picked the next one. */
  const over = async () => {
    end();
    await working;
    await app.line.next();
  };
  return { ...app, starts, over };
}

void test("a fit after the first turn waits for the agent on its confirmed website", LIMIT, (t) =>
  inWorkspace(async (workspace, folder) => {
    await addSupportCv(workspace);
    const { line, starts, over } = await besideOrchard(workspace, t.signal);
    const application = await job(workspace, "Kestrel");
    const ran: AnyScope[] = [];
    const next: NextTurns = {
      ...nextOf(folder, workspace),
      line: line.up,
      asks: { front: true, handedBack: true, phone: 7, allowed, stands: () => true },
      runTurn: async (scope) => {
        ran.push(scope);
        await workspace(recordJob(folder, application, JOB));
        await confirm(workspace, application, FORM);
        return true;
      },
      runIfIdle: () => assert.fail("The other agent is on that website"),
    };
    const link = "https://kestrel.example/jobs/1";
    await turnThenFit(next, { application, link, turn: words(link) });
    assert.equal(ran.length, 1);
    assert.equal(line.atWork(application), false);
    assert.deepEqual(await order(line), [application]);
    const [entry] = (await line.view()).entries;
    assert.equal(entry?.why, "site");
    // The turn that waits is no Hand back any more.
    const [kept] = await workspace(waitingLine);
    assert.deepEqual(kept, { application, handedBack: false, phone: { id: 7 } });
    assert.equal(await workspace(statusOf(application)), "in_progress");
    await over();
    assert.deepEqual(
      starts.map((one) => one.application),
      [application],
    );
    assert.equal(starts[0]?.asks.allowed, allowed);
    assert.equal(starts[0]?.asks.stands, undefined);
  }),
);

void test("the first turn after a search waits for the agent on the website it found", LIMIT, (t) =>
  inWorkspace(async (workspace, folder) => {
    const { line, starts, over } = await besideOrchard(workspace, t.signal);
    const application = await workspace(startFromWords("Orchard, map reader"));
    const link = "https://orchard.example/jobs/map-reader";
    const recipient = { searchModel: null };
    const next: NextTurns = confirmedTurns(
      {
        ...nextOf(folder, workspace),
        line: line.up,
        runTurn: async (scope) => {
          if (!("search" in scope)) assert.fail("The search comes first");
          const run = await workspace(startRun(application, "codex"));
          await scope.search.found([link]);
          await scope.search.said(link);
          const note = await scope.search.settle(run);
          await workspace(endRun(run, "ended", note));
          return note === undefined;
        },
        runIfIdle: () => assert.fail("The other agent is on that website"),
      },
      { recipient, once: { name: "relay", address: null } },
    );
    await searchThenJob(next, application);
    assert.deepEqual(await order(line), [application]);
    await over();
    // What the person agreed to for one run alone was the search's.
    assert.deepEqual(
      starts.map(({ asks }) => asks.confirmed),
      [{ recipient, once: undefined }],
    );
  }),
);
