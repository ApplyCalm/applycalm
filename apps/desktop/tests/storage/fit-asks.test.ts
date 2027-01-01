// The fit card answered while the agent's own request waits, in a run with the person's own setup
// (ARCHITECTURE §3.3): a job the person skips asks nothing more, and a CV they choose leaves the
// request for them to answer. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob, statusOf } from "@applycalm/core/applications";
import { runsOf } from "@applycalm/core/runs";
import { type FakeReply, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobRuns } from "../../src/main/job-run.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { addSupportCv, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const TURN = { threadId: "thread", turnId: "turn", startedAtMs: 0 };
const METHOD = "item/commandExecution/requestApproval";
const asks = ["one", "two"].map((itemId) => ({
  method: METHOD,
  params: { ...TURN, itemId, command: `ls ${itemId}`, cwd: "/stand-in" },
  afterCalls: true as const,
}));

/** A fit turn that proposed a CV and waits on the first of two commands, on a confirmed site. */
async function askedAfterFit(workspace: Workspace, folder: string) {
  const cv = await addSupportCv(workspace);
  const heard: FakeReply[] = [];
  const fit = { strengths: [], gaps: [] };
  const propose = {
    name: "ac_resume_propose",
    arguments: { cv, reasons: ["It shows support"], fit },
  };
  const { options } = await setup(workspace, folder, () =>
    fakeHarness([propose], { asks, ownSetup: true }, undefined, async (reply) => {
      heard.push(reply);
    }),
  );
  const job = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const application = await workspace(addApplication({ ...job, status: "in_progress" }));
  await workspace(recordJob(folder, application, JOB));
  await confirm(workspace, application, ORCHARD);
  const shown = Promise.withResolvers<void>();
  const runs = jobRuns({
    ...options,
    ownSetup: () => true,
    changed: () => {
      if (runs.waitingApprovals(application).length > 0) shown.resolve();
    },
  });
  const works = runs.goOn(application, LINK);
  await Promise.race([shown.promise, works]);
  const [asked] = runs.waitingApprovals(application);
  assert.ok(asked !== undefined, "the command waits on the person");
  const answers = () => heard.filter(({ tool }) => tool === METHOD).map(({ reply }) => reply);
  const kept = async () =>
    (await workspace(runsOf(application)))
      .flatMap(({ events }) => events)
      .flatMap((event) => (event.kind === "approvalAnswer" ? [event.answer] : []));
  return { application, cv, runs, works, asked, answers, kept };
}

/** Runs `body` on such a turn, and ends it. */
async function asksAfterFit(
  workspace: Workspace,
  folder: string,
  body: (turn: Awaited<ReturnType<typeof askedAfterFit>>) => Promise<void>,
) {
  const turn = await askedAfterFit(workspace, folder);
  try {
    await body(turn);
  } finally {
    await turn.runs.stop(turn.application);
    await turn.works;
  }
}

const NO = { result: { decision: "decline" } };
const LIMIT = { timeout: 20_000 };

void test(
  "a job skipped while its agent's request waits is a no to it, and asks nothing more",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) =>
      asksAfterFit(workspace, folder, async (turn) => {
        const { application, runs, works, asked, answers, kept } = turn;
        const { skip } = runs;
        await skip(application);
        assert.deepEqual(runs.waitingApprovals(application), []);
        const late = { run: asked.run, number: asked.number, allowed: true };
        assert.equal(await runs.answerApproval(application, late), false);
        await works;
        assert.deepEqual(answers(), [NO, NO]);
        assert.deepEqual(await kept(), ["unanswered"]);
        assert.equal(await workspace(statusOf(application)), "archived");
      }),
    ),
);

void test(
  "a CV chosen while the agent's request waits leaves the request for the person",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) =>
      asksAfterFit(workspace, folder, async ({ application, cv, runs, asked, answers, kept }) => {
        await runs.chooseCv(application, cv, "en");
        const events = (await workspace(runsOf(application))).flatMap((run) => run.events);
        const chosen = events.findLast((event) => event.kind === "cvChoice");
        assert.equal(chosen?.cv, cv);
        assert.deepEqual(runs.waitingApprovals(application), [asked]);
        assert.deepEqual([answers(), await kept()], [[], []]);
      }),
    ),
);
