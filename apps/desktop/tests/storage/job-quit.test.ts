// A quit that comes once a turn is over (Next 94), or just after the person answered a card of one at
// work (Next 1339). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { listApplications } from "@applycalm/core/applications";
import { runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { withTool } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { ANSWERS_MS, type Approvals, type AskingTurn } from "../../src/main/job-approvals.ts";
import { quitRuns } from "../../src/main/job-cleanup.ts";
import { turnThenFit } from "../../src/main/job-next.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };
const never = new AbortController().signal;

void test("a quit between a turn's end and its next step waits for that step", () =>
  inWorkspace(async (workspace, folder) => {
    const { options, application, link } = await setup(workspace, folder, () => fakeHarness([]));
    const runs = sharedRuns(options, readerManager(options.changed));
    const starting = oneAtATime();
    const { next } = nextTurnsOf(runs, starting);
    const between = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const over: string[] = [];
    const held: Workspace = async (effect) => {
      between.resolve();
      await release.promise;
      return workspace(effect);
    };
    const scope = { application, link, turn: words(link), tools: emptyServer };
    const steps = turnThenFit({ ...next, workspace: held }, scope).then(() => over.push("steps"));
    await Promise.race([between.promise, steps]);
    assert.equal(runs.working.size, 0);
    const quit = quitRuns(runs, starting).then(() => over.push("quit"));
    await setImmediate();
    assert.deepEqual(over, []);
    release.resolve();
    await Promise.all([steps, quit]);
    assert.deepEqual(over, ["steps", "quit"]);
    assert.equal((await workspace(runsOf(application))).length, 1);
  }));

/** Lets all that waits for nothing go on, as the end of a stopped turn does. */
async function settled() {
  for (let turn = 0; turn < 100; turn += 1) await setImmediate();
}

/** What the test holds back: the look at the page's site, and the word that the next write is done. */
interface Slow {
  site?: Promise<unknown>;
  wrote?: Promise<unknown>;
}

/** The runs of an application, whose first card the person `says` yes or no to once it is `shown`. */
async function asked(workspace: Workspace, folder: string, harness = fakeHarness([])) {
  const { options, application, link } = await setup(workspace, folder, () => harness);
  const shown = Promise.withResolvers<void>();
  const changed = () => {
    if (runs.approvals.waitingApprovals(application).length > 0) shown.resolve();
  };
  const slow: Slow = {};
  const slowly: Workspace = async (effect) => {
    const { wrote } = slow;
    delete slow.wrote;
    const kept = await workspace(effect);
    await wrote;
    return kept;
  };
  const runs = sharedRuns({ ...options, changed, workspace: slowly }, readerManager(changed));
  const onSite = async () => {
    await slow.site;
    return true;
  };
  const says = (allowed: boolean) => {
    const [waits] = runs.approvals.waitingApprovals(application);
    return runs.approvals.answerApproval(application, { ...(waits ?? assert.fail()), allowed });
  };
  const kept = async () =>
    (await workspace(runsOf(application))).flatMap(({ events }) =>
      events.flatMap((event) => (event.kind === "approvalAnswer" ? [event.answer] : [])),
    );
  return { runs, application, link, shown: shown.promise, slow, onSite, says, kept };
}

/** A real turn at work that waits for its stop, and the card of what its agent `asks`. */
async function carded<T>(
  workspace: Workspace,
  folder: string,
  asks: (live: Approvals, turn: AskingTurn) => Promise<T>,
) {
  const began = Promise.withResolvers<void>();
  const end = { waits: true, starts: async () => began.resolve() };
  const at = await asked(workspace, folder, fakeHarness([], end));
  const { runs, application, link, onSite } = at;
  const starting = oneAtATime();
  const { next } = nextTurnsOf(runs, starting);
  void next.runTurn({ application, link, turn: words(link), tools: emptyServer });
  await began.promise;
  const { run, over: ended } = runs.latestRun.get(application) ?? assert.fail();
  const how = asks(runs.approvals, { application, run, ended, onSite });
  await Promise.race([at.shown, how]);
  // The turn's start still writes, and a write the test holds back is to be the answer's.
  await settled();
  return { ...at, starting, ended, how };
}

const addsJob = (live: Approvals, turn: AskingTurn) =>
  live.askingToAdd(turn)({ kind: "application", company: "Harbor Grid", role: "Designer" }, never);
const command = { kind: "command", command: "ls ~/Notes", cwd: "/stand-in", access: [] } as const;
const runsCommand = (live: Approvals, turn: AskingTurn) =>
  live.askingHow(turn)(command, never, () => true);

for (const when of ["before the quit", "as the quit waits for a turn that starts"] as const)
  void test(
    `a quit stops every turn at once and keeps a yes pressed ${when}, with its job`,
    LIMIT,
    () =>
      inWorkspace(async (workspace, folder) => {
        const a = await carded(workspace, folder, addsJob);
        const { runs, starting } = a;
        // The agent of another application fills its form meanwhile.
        let filled = 0;
        const fills = Effect.forever(Effect.promise(async () => ((filled += 1), setImmediate())));
        runs.working.set(a.application + 1, Effect.runFork(fills));
        const site = Promise.withResolvers<void>();
        const start = Promise.withResolvers<void>();
        a.slow.site = site.promise;
        const early = when === "before the quit" ? a.says(true) : undefined;
        if (early === undefined) void starting.inTurn(() => start.promise);
        const quit = quitRuns(runs, starting);
        await setImmediate();
        const counts = early ?? a.says(true);
        start.resolve();
        await settled();
        const before = filled;
        await settled();
        assert.deepEqual([a.ended.aborted, filled], [true, before], "neither agent goes on");
        site.resolve();
        assert.equal(await counts, true);
        const came = await a.how;
        assert.ok("added" in came);
        await quit;
        assert.deepEqual(await a.kept(), ["allowed"]);
        assert.ok((await workspace(listApplications)).some(({ id }) => id === came.added));
      }),
  );

void test("a no pressed just before a quit is kept", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { runs, starting, says, kept } = await carded(workspace, folder, runsCommand);
    const counts = says(false);
    await quitRuns(runs, starting);
    assert.equal(await counts, true);
    assert.deepEqual(await kept(), ["refused"]);
  }),
);

void test(
  "a yes to a command kept as its turn stops says that nobody heard it once the quit is over",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const at = await carded(workspace, folder, runsCommand);
      const { runs, starting, slow, says, kept } = at;
      const wrote = Promise.withResolvers<void>();
      slow.wrote = wrote.promise;
      const counts = says(true);
      while ((await kept()).length === 0) await setImmediate();
      assert.deepEqual(await kept(), ["allowed"]);
      const quit = quitRuns(runs, starting).then(kept);
      await settled();
      wrote.resolve();
      assert.deepEqual(await quit, ["unanswered"]);
      assert.equal(await counts, false);
    }),
);

void test("a quit ends though an answer is never kept", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { runs, starting, slow, says, kept } = await carded(workspace, folder, addsJob);
    slow.site = Promise.withResolvers<void>().promise;
    const counts = says(true);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = quitRuns(runs, starting);
      await settled();
      mock.timers.tick(ANSWERS_MS);
      await quit;
    } finally {
      mock.timers.reset();
    }
    assert.equal(await counts, false);
    assert.deepEqual(await kept(), ["unanswered"]);
  }),
);

/** What Kiro asks at the end of a turn about changes that the person's own rules let through. */
const REVIEW = {
  toolCall: { toolCallId: "end", title: "Review changes" },
  options: [
    { optionId: "yes", name: "Allow", kind: "allow_once" },
    { optionId: "no", name: "Deny", kind: "reject_once" },
  ],
  _meta: {
    kiro: { type: "turn_approval", files: [{ path: "/made-up/a.txt", toolCallId: "rule" }] },
  },
};

void test("Kiro hears no refusal in the place of a yes that a quit meets", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { runs, application, shown, slow, onSite, says } = await asked(workspace, folder);
    const run = await workspace(startRun(application, "codex"));
    const over = new AbortController();
    const asks = runs.approvals.asking({ application, run, ended: over.signal, onSite });
    const quits = async (tool: Parameters<Parameters<typeof withTool>[1]>[0]) => {
      tool.plant("permits", JSON.stringify([{ request: REVIEW }]));
      const fiber = Effect.runFork(tool.turn("two"));
      runs.working.set(application, fiber);
      runs.ends.keep(fiber, { over });
      await shown;
      const site = Promise.withResolvers<void>();
      slow.site = site.promise;
      const counts = says(true);
      const quit = quitRuns(runs, oneAtATime());
      await setImmediate();
      site.resolve();
      await quit;
      assert.equal(await counts, false);
      // The stand-in writes down each answer it hears.
      await assert.rejects(tool.kept("answers"), { code: "ENOENT" });
    };
    await withTool("kiro", quits, { ownSetup: true, asks });
  }),
);
