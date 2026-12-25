// A pack or email is made once, however many times it falls due: an answer given as the fill ends
// makes it due for the fill's own next turn and for the answer's. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { dueTurn } from "@applycalm/core/fit";
import { append, endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { goOn, type NextTurns } from "../../src/main/job-next.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const PACK = {
  kind: "pack",
  file: "resume.pdf",
  answers: [],
  note: "Attach it on the board.",
  at: "2026-12-25T09:00:00.000Z",
} as const;

const noTab = () => assert.fail("No tab may open");

/** An application on a board whose approved CV waits for its pack, its turns and their starts. */
async function packTurns(
  workspace: Workspace,
  folder: string,
  script: (start: number) => Harness<unknown>,
) {
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const run = await workspace(startRun(application, "codex"));
  const evidence = "Only a job board lists this role.";
  await workspace(proposeRoute(run, { kind: "board_only", evidence }));
  await workspace(endRun(run, "ended"));
  assert.equal(await workspace(dueTurn(application)), "pack");
  let starts = 0;
  const { options } = await setup(workspace, folder, () => {
    starts += 1;
    return script(starts);
  });
  const changed = (id: number) => assert.equal(id, application);
  const readers = readerManager(noTab, () => undefined);
  const { next } = nextTurnsOf(sharedRuns({ ...options, changed }, readers), oneAtATime());
  const last = async () => (await workspace(runsOf(application))).at(-1);
  const keep = async () => {
    const made = await last();
    assert.ok(made);
    await workspace(append(made.id, [PACK]));
  };
  return { application, next, last, keep, starts: () => starts };
}

void test("a pack turn asked for while another makes the pack leaves that one at work", () =>
  inWorkspace(async (workspace, folder) => {
    const working = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const released = async () => {
      working.resolve();
      await release.promise;
    };
    const turns = await packTurns(workspace, folder, (start) =>
      fakeHarness([], start === 1 ? { released } : {}),
    );
    const { application, next } = turns;
    const first = goOn(next, application, LINK);
    try {
      await Promise.race([working.promise, first]);
      await goOn(next, application, LINK);
      assert.equal(turns.starts(), 1);
      await turns.keep();
    } finally {
      release.resolve();
      await first;
    }
    assert.equal(turns.starts(), 1);
    const end = await turns.last();
    assert.deepEqual([end?.state, end?.events.at(-1)?.kind], ["ended", "pack"]);
  }));

void test("a pack turn starts nothing once another made the pack since it became due", () =>
  inWorkspace(async (workspace, folder) => {
    const turns = await packTurns(workspace, folder, () => fakeHarness([]));
    const { application, next } = turns;
    const runTurn: NextTurns["runTurn"] = async (scope) => {
      await turns.keep();
      return next.runTurn(scope);
    };
    await goOn({ ...next, runTurn }, application, LINK);
    assert.equal(turns.starts(), 0);
  }));
