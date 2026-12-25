// What a helper is told of its application, and of one whose site the person takes back meanwhile
// (ARCHITECTURE §3.7). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { recordJob } from "@applycalm/core/applications";
import { helpersOf, readHandoverBrief } from "@applycalm/core/helpers";
import { endRun, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { jobRuns } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { addSupportCv, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { emptyServer, inWorkspace, setup } from "./job-run-setup.ts";
import { type Beside, besideIn, onSite, revoke, takeBack } from "./side-chat-setup.ts";

const ASK = "Is my notice too long?";
const cue = () => Promise.withResolvers<void>();

/** The person's helper on the application's own agent. */
async function asks({ jobs, folder, application }: Beside): Promise<void> {
  const own = runAgent(folder, { language: "en", appearance: "light" }, undefined);
  assert.equal(await jobs.askHelper(application, ASK, own), "asked");
}

/** How the last helper ended, and the brief that is kept with it. */
async function ended({ workspace, application }: Beside) {
  const helper = (await workspace(helpersOf(application))).at(-1);
  assert.ok(helper);
  const { state, why, result, id } = helper;
  return { state, why, result, brief: JSON.stringify(await workspace(readHandoverBrief(id))) };
}
const GONE = { state: "failed", why: "siteTakenBack", result: null };

void test("a helper gets the answers given for the application, and none that looks private", () =>
  besideIn({ says: "No." }, async (at) => {
    await onSite(at);
    await asks(at);
    await at.helped();
    const { state, brief } = await ended(at);
    assert.equal(state, "finished");
    for (const told of [brief, at.turns[0]?.task ?? ""]) {
      assert.ok(told.includes("Four weeks"));
      for (const own of ["X1234567", "What is your passport number?"])
        assert.ok(!told.includes(own));
    }
  }));

void test("a helper that starts once the site is taken back gets nothing the site gave, and answers", () =>
  besideIn({ says: "I can't see your answers." }, async (at) => {
    await onSite(at);
    await asks(at);
    // The next call after its run is kept is the read of what it is told.
    const reading = at.holdNext();
    await reading.reached.promise;
    await revoke(at);
    const heard = at.jobs.siteTakenBack();
    reading.released.resolve();
    await heard;
    await at.helped();
    const { state, brief } = await ended(at);
    assert.equal(state, "finished");
    for (const told of [brief, at.turns[0]?.task ?? "Four weeks"])
      assert.ok(!told.includes("Four weeks"));
  }));

void test("a site taken back as the helper's AI starts ends the helper, which says why", async () => {
  const [starting, up] = [cue(), cue()];
  const starts = () => {
    starting.resolve();
    return up.promise;
  };
  await besideIn({ starts, says: "Too late." }, async (at) => {
    await onSite(at);
    await asks(at);
    await starting.promise;
    await takeBack(at);
    up.resolve();
    const { brief: _brief, ...end } = await ended(at);
    assert.deepEqual(end, GONE);
  });
});

void test("one that has its task goes on, and so does one of an application with no site yet", async () => {
  const [starting, up] = [cue(), cue()];
  const starts = () => {
    starting.resolve();
    return up.promise;
  };
  await besideIn({ starts, says: "It depends." }, async (at) => {
    await at.workspace(recordJob(at.folder, at.application, JOB));
    await at.workspace(endRun(await at.workspace(startRun(at.application, "codex")), "ended"));
    await asks(at);
    await starting.promise;
    await at.jobs.siteTakenBack();
    up.resolve();
    await at.helped();
    assert.equal((await ended(at)).state, "finished");
  });
  const [working, over] = [cue(), cue()];
  const released = () => {
    working.resolve();
    return over.promise;
  };
  await besideIn({ released, says: "It depends." }, async (at) => {
    await onSite(at);
    await asks(at);
    await working.promise;
    await takeBack(at);
    over.resolve();
    await at.helped();
    assert.equal((await ended(at)).result, "It depends.");
  });
});

void test("a helper the agent asked ends the same way", () =>
  inWorkspace(async (workspace, folder) => {
    const [starting, up, over] = [cue(), cue(), cue()];
    const ends = [
      fakeHarness([]),
      fakeHarness([{ name: "ac_delegate", arguments: { task: ASK } }], {
        released: () => over.promise,
      }),
      fakeHarness([], {
        starts: () => {
          starting.resolve();
          return up.promise;
        },
      }),
    ];
    const { options, application } = await setup(
      workspace,
      folder,
      () => ends.shift() ?? fakeHarness([]),
    );
    const jobs = jobRuns(options);
    await workspace(recordJob(folder, application, JOB));
    await confirm(workspace, application, ORCHARD);
    await addSupportCv(workspace);
    const turns = jobs.turnThenFit({
      application,
      link: LINK,
      turn: jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" }),
      tools: emptyServer,
    });
    await starting.promise;
    await revoke({ workspace, application });
    await jobs.siteTakenBack();
    up.resolve();
    const [helper] = await workspace(helpersOf(application));
    assert.deepEqual([helper?.asker, helper?.state, helper?.why], ["agent", "failed", GONE.why]);
    over.resolve();
    await turns;
    await jobs.quit();
  }));
