// What the agent of a run with the person's own setup asks them, from the ask to the answer the
// agent hears (ARCHITECTURE §3.3), on a real workspace. Every way out but their yes is a no.
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "@applycalm/core/applications";
import { endTurn } from "@applycalm/core/approvals";
import { runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { AskPerson, HarnessAsk } from "@applycalm/harness-bridge/asks";
import { approvals } from "../../src/main/job-approvals.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const COMMAND: HarnessAsk = {
  kind: "command",
  command: "ls ~/Notes",
  cwd: "/stand-in",
  access: [],
};
const QUESTIONS: HarnessAsk = {
  kind: "questions",
  questions: [
    {
      id: "shop",
      header: "Shop",
      question: "Which shop?",
      options: [{ label: "Orchard", description: "" }],
      other: false,
    },
  ],
};
const never = new AbortController().signal;

/** A run at work that can ask, on a site the person holds confirmed until `site.held` is false. */
async function asking(workspace: Workspace, folder: string) {
  const { application, options } = await setup(workspace, folder, () => fakeHarness([]));
  const run = await workspace(startRun(application, "codex"));
  const site = { held: true };
  const ended = new AbortController();
  const failures: unknown[] = [];
  let shown = Promise.withResolvers<void>();
  // What happens once the next piece of work on the workspace has begun, if anything.
  const next: { write?: () => void } = {};
  const live = approvals({
    ...options,
    workspace: (effect) => {
      const work = workspace(effect);
      next.write?.();
      return work;
    },
    takeFailed: (error) => failures.push(error),
    cleanupFailed: assert.ifError,
    changed: (id) => {
      assert.equal(id, application);
      if (live.waitingApprovals(id).length > 0) shown.resolve();
    },
  });
  const turn = { application, run, ended: ended.signal, onSite: async () => site.held };
  const saved = async () => (await workspace(runsOf(application))).at(-1)?.events ?? [];
  return {
    application,
    run,
    site,
    ended,
    failures,
    live,
    /** Asks for `wanted` and resolves once the page can show it, with the agent's own wait. */
    ask: async (
      wanted: HarnessAsk,
      gone: AbortSignal = never,
      stands: Parameters<AskPerson>[2] = () => true,
    ) => {
      shown = Promise.withResolvers();
      const heard = live.asking(turn)(wanted, gone, stands);
      await Promise.race([shown.promise, heard]);
      return { heard };
    },
    /** How each request of the run ended, the first first. */
    kept: async () =>
      (await saved()).flatMap((event) => (event.kind === "approvalAnswer" ? [event.answer] : [])),
    turn,
    next,
    status: () => workspace(statusOf(application)),
  };
}

void test("a request waits with what it asks, and the person's yes reaches the agent", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask, kept, status } = await asking(workspace, folder);
    const { heard } = await ask(COMMAND);
    assert.deepEqual(live.waitingApprovals(application), [{ run, number: 1, ask: COMMAND }]);
    assert.equal(await status(), "needs_you");
    assert.equal(await live.answerApproval(application, { run, number: 1, allowed: true }), true);
    assert.deepEqual(await heard, { allowed: true });
    assert.deepEqual(live.waitingApprovals(application), []);
    assert.deepEqual(await kept(), ["allowed"]);
    assert.equal(await status(), "in_progress");
    const saved = JSON.stringify(await workspace(runsOf(application)));
    assert.ok(!saved.includes("Notes"), "the command stays out of the workspace");
  }));

void test("what a change writes is there for its card alone, and never in the workspace", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask } = await asking(workspace, folder);
    const change = { change: "add", path: "/stand-in/plum.md", diff: "+Orchard" } as const;
    const files: HarnessAsk = { kind: "files", changes: [change] };
    const { heard } = await ask(files);
    assert.deepEqual(live.waitingApprovals(application)[0]?.ask, files);
    await live.answerApproval(application, { run, number: 1, allowed: true });
    await heard;
    const saved = JSON.stringify(await workspace(runsOf(application)));
    for (const word of ["plum", "Orchard"]) assert.ok(!saved.includes(word), word);
  }));

void test("a yes that no longer stands reaches the agent as a no, and the run says why", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask, kept, status } = await asking(workspace, folder);
    const way = { free: true };
    const change = { change: "add", path: "/stand-in/plum.md", diff: "+Orchard" } as const;
    const { heard } = await ask({ kind: "files", changes: [change] }, never, () => way.free);
    way.free = false;
    assert.equal(await live.answerApproval(application, { run, number: 1, allowed: true }), false);
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(await kept(), ["overtaken"]);
    assert.equal(await status(), "in_progress");
    // A no stays the person's own, whatever stands there.
    const second = await ask({ kind: "files", changes: [change] }, never, () => false);
    assert.equal(await live.answerApproval(application, { run, number: 2, allowed: false }), true);
    await second.heard;
    assert.deepEqual(await kept(), ["overtaken", "refused"]);
  }));

void test("a look at the page that fails after the yes leaves no request open", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask, failures, kept, status } = await asking(workspace, folder);
    const broken = new Error("The tab is gone.");
    const { heard } = await ask(COMMAND, never, () => Promise.reject(broken));
    assert.equal(await live.answerApproval(application, { run, number: 1, allowed: true }), false);
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(failures, [broken]);
    assert.deepEqual(await kept(), ["unanswered"]);
    assert.equal(await status(), "in_progress");
  }));

void test("the first press counts, and a press after it changes nothing", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask, kept } = await asking(workspace, folder);
    const { heard } = await ask(COMMAND);
    const presses = [false, true].map((allowed) =>
      live.answerApproval(application, { run, number: 1, allowed }),
    );
    assert.deepEqual(await Promise.all(presses), [true, false]);
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(await kept(), ["refused"]);
  }));

void test("an answer for another request, run or application leaves the request waiting", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask, kept } = await asking(workspace, folder);
    const { heard } = await ask(COMMAND);
    assert.deepEqual(
      await Promise.all([
        live.answerApproval(application, { run, number: 2, allowed: true }),
        live.answerApproval(application, { run: run + 1, number: 1, allowed: true }),
        live.answerApproval(application + 1, { run, number: 1, allowed: true }),
      ]),
      [false, false, false],
    );
    assert.equal(live.waitingApprovals(application).length, 1);
    assert.deepEqual(await kept(), []);
    assert.equal(await live.answerApproval(application, { run, number: 1, allowed: false }), true);
    await heard;
  }));

void test("two requests at once each take their own answer", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask, status } = await asking(workspace, folder);
    const first = await ask(COMMAND);
    const second = await ask({ ...COMMAND, command: "pwd" });
    await live.answerApproval(application, { run, number: 2, allowed: true });
    assert.deepEqual(await second.heard, { allowed: true });
    assert.equal(await status(), "needs_you");
    await live.answerApproval(application, { run, number: 1, allowed: false });
    assert.deepEqual(await first.heard, { allowed: false });
    assert.equal(await status(), "in_progress");
  }));

void test("a turn that ends refuses what waits, and its end keeps it as unanswered", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, ended, live, ask, kept } = await asking(workspace, folder);
    const { heard } = await ask(COMMAND);
    ended.abort();
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(live.waitingApprovals(application), []);
    await workspace(endTurn(run, "failed"));
    assert.deepEqual(await kept(), ["unanswered"]);
    assert.equal(await live.answerApproval(application, { run, number: 1, allowed: true }), false);
    assert.deepEqual(await kept(), ["unanswered"]);
    const late = await ask(COMMAND);
    assert.deepEqual(await late.heard, { allowed: false });
    assert.deepEqual(await kept(), ["unanswered"]);
  }));

void test("a request the agent takes back goes, and the run goes on", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, live, ask, kept, status } = await asking(workspace, folder);
    const gone = new AbortController();
    const { heard } = await ask(COMMAND, gone.signal);
    gone.abort();
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(live.waitingApprovals(application), []);
    assert.deepEqual(await kept(), ["unanswered"]);
    assert.equal(await status(), "in_progress");
  }));

void test("a site the person took back refuses what waits and shows no later request", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, site, live, ask, kept } = await asking(workspace, folder);
    const { heard } = await ask(COMMAND);
    await live.siteTakenBack();
    assert.equal(live.waitingApprovals(application).length, 1, "another site was taken back");
    site.held = false;
    await live.siteTakenBack();
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(await kept(), ["unanswered"]);
    const later = await ask(COMMAND);
    assert.deepEqual(await later.heard, { allowed: false });
    assert.deepEqual(await kept(), ["unanswered"]);
  }));

void test("a yes on a site taken back a moment before is a no", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, site, live, ask, kept } = await asking(workspace, folder);
    const { heard } = await ask(COMMAND);
    site.held = false;
    assert.equal(await live.answerApproval(application, { run, number: 1, allowed: true }), false);
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(await kept(), ["unanswered"]);
  }));

void test("a site taken back while a request is being kept refuses it, and no card opens", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, site, turn, live, ask, kept } = await asking(workspace, folder);
    turn.onSite = async () => {
      // The person takes the site back right after the first look, before the request can wait.
      turn.onSite = async () => site.held;
      site.held = false;
      await live.siteTakenBack();
      return true;
    };
    const { heard } = await ask(COMMAND);
    assert.deepEqual(live.waitingApprovals(application), []);
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(await kept(), ["unanswered"]);
  }));

void test("a yes the agent stopped waiting for as it was kept is not kept as one", () =>
  inWorkspace(async (workspace, folder) => {
    const held = await asking(workspace, folder);
    const { application, run, live, ask, kept, status } = held;
    const gone = new AbortController();
    const { heard } = await ask(COMMAND, gone.signal);
    held.next.write = () => gone.abort();
    assert.equal(await live.answerApproval(application, { run, number: 1, allowed: true }), false);
    assert.deepEqual(await heard, { allowed: false });
    assert.deepEqual(await kept(), ["unanswered"]);
    assert.equal(await status(), "in_progress");
  }));

void test("a page that goes refuses all that waits", () =>
  inWorkspace(async (workspace, folder) => {
    const { live, ask, kept } = await asking(workspace, folder);
    const first = await ask(COMMAND);
    const second = await ask(COMMAND);
    live.pageGone();
    assert.deepEqual(await first.heard, { allowed: false });
    assert.deepEqual(await second.heard, { allowed: false });
    assert.deepEqual(await kept(), ["unanswered", "unanswered"]);
  }));

void test("a yes to questions needs an answer that fits each, and the answers are not kept", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask, kept } = await asking(workspace, folder);
    const { heard } = await ask(QUESTIONS);
    const yes = { run, number: 1, allowed: true };
    for (const answers of [undefined, [], [" "], ["Bakery"], ["Orchard", "Orchard"]])
      await assert.rejects(
        live.answerApproval(application, { ...yes, ...(answers === undefined ? {} : { answers }) }),
      );
    assert.equal(live.waitingApprovals(application).length, 1);
    await live.answerApproval(application, { ...yes, answers: ["Orchard"] });
    assert.deepEqual(await heard, { allowed: true, answers: { shop: "Orchard" } });
    assert.deepEqual(await kept(), ["allowed"]);
    const saved = JSON.stringify(await workspace(runsOf(application)));
    assert.ok(!saved.includes("Orchard"), "the answer stays out of the workspace");
  }));

void test("a question takes its answer whatever the agent calls it", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run, live, ask } = await asking(workspace, folder);
    const ids = ["constructor", "__proto__", "q".repeat(300)];
    const questions = ids.map((id) => ({ id, header: "", question: id, options: [], other: true }));
    const { heard } = await ask({ kind: "questions", questions });
    await live.answerApproval(application, {
      run,
      number: 1,
      allowed: true,
      answers: ["a", "b", "c"],
    });
    const given = await heard;
    const answers = given.allowed ? Object.entries(given.answers ?? {}) : [];
    assert.deepEqual(
      answers,
      ids.map((id, index) => [id, ["a", "b", "c"][index]]),
    );
  }));

void test("a request that cannot be kept is refused, and the failure is told", () =>
  inWorkspace(async (workspace, folder) => {
    const { run, failures, ask } = await asking(workspace, folder);
    await workspace(endTurn(run, "ended"));
    const { heard } = await ask(COMMAND);
    assert.deepEqual(await heard, { allowed: false });
    assert.equal(failures.length, 1);
  }));
