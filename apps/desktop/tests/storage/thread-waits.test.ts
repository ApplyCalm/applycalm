// How the agent of one application waits for another one (ARCHITECTURE §3.6), on a real workspace.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { answerApproval, askApproval } from "@applycalm/core/approvals";
import { handOff } from "@applycalm/core/fill";
import { waitForReset } from "@applycalm/core/limit-waits";
import { askQuestion } from "@applycalm/core/questions";
import { changeStatus, endRun, startRun } from "@applycalm/core/runs";
import { setSettled } from "@applycalm/core/settle";
import { joinLine } from "@applycalm/core/waiting-line";
import type { ThreadWork } from "@applycalm/harness-bridge/tools/threads";
import { goingTurns } from "../../src/main/job-going.ts";
import { threadWaits } from "../../src/main/thread-waits.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { inWorkspace } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };
/** Longer than any test may take, so a wait that ends did so for its reason. */
const LONG_MS = 60_000;
const calling = () => new AbortController().signal;
const over = (work: ThreadWork["work"]) => ({ work, timedOut: false });
const STILL = { work: "working", timedOut: true };

/** An application with no turn yet, and the waits of another one's turn, which `turn` ends. */
async function scene(workspace: Workspace) {
  // Made-up data only (AGENTS.md, rule 8).
  const application = await workspace(
    addApplication({
      company: "Kestrel Couriers",
      roleTitle: "Designer",
      location: null,
      sourceUrl: "https://jobs.example.com/kestrel",
      status: "in_progress",
    }),
  );
  const going = goingTurns(() => {});
  const turn = new AbortController();
  /** The applications the line has a chain of turns of, and whether the person lets agents look. */
  const now = { chains: new Set<number>(), allowed: true };
  let looks = 0;
  const heard = new Map<number, () => void>();
  /** Counts each look, as one read of the workspace is one. */
  const counted: Workspace = async (effect) => {
    const came = await workspace(effect);
    looks += 1;
    heard.get(looks)?.();
    return came;
  };
  const line = { atWork: (id: number) => now.chains.has(id) };
  const runs = { options: { workspace: counted }, working: new Map(), driven: new Map() };
  const waited = threadWaits(
    { ...runs, going, line },
    { ended: turn.signal },
    async () => now.allowed,
    { lookMs: 5, againMs: 5 },
  );
  /** Resolves once the waits looked `more` times from here on. */
  const looked = (more: number) => new Promise<void>((resolve) => heard.set(looks + more, resolve));
  return { application, going, turn, now, waited, looked };
}

void test(
  "a wait lasts while the agent works beside a question, and tells that the person is needed after it",
  LIMIT,
  () =>
    inWorkspace(async (workspace) => {
      const { application, waited, looked } = await scene(workspace);
      const run = await workspace(startRun(application, "codex"));
      await workspace(askQuestion(run, { question: "Why maps?" }));
      assert.deepEqual(await waited(application, 1, calling()), STILL);
      const waits = waited(application, LONG_MS, calling());
      await looked(4);
      await workspace(endRun(run, "ended"));
      assert.deepEqual(await waits, over("needsPerson"));
    }),
);

void test("a wait ends at a request the other agent stands still for", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const { application, waited } = await scene(workspace);
    const run = await workspace(startRun(application, "codex"));
    const job = { company: "Harbor Grid", role: "Designer" };
    await workspace(askApproval(run, { asks: "application", job }));
    // It suggests that one and works on.
    assert.deepEqual(await waited(application, 1, calling()), STILL);
    await workspace(answerApproval(run, 1, "refused"));
    await workspace(askApproval(run, { asks: "command" }));
    assert.deepEqual(await waited(application, LONG_MS, calling()), over("needsPerson"));
  }),
);

void test(
  "a wait lasts between two turns that follow each other, and to the end of a request",
  LIMIT,
  () =>
    inWorkspace(async (workspace) => {
      const { application, going, now, waited, looked } = await scene(workspace);
      await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
      now.chains.add(application);
      const waits = waited(application, LONG_MS, calling());
      await looked(4);
      const next = Promise.withResolvers<void>();
      const request = going.through(application, () => next.promise);
      now.chains.delete(application);
      await looked(4);
      await workspace(setSettled(application, true));
      next.resolve();
      await request;
      assert.deepEqual(await waits, over("idle"));
    }),
);

void test("one the person gave back that waits in the line is not waited for", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const { application, going, now, waited } = await scene(workspace);
    const run = await workspace(startRun(application, "codex"));
    await workspace(handOff(run, { reason: "login_required", message: "Sign in first." }));
    await workspace(endRun(run, "ended"));
    assert.deepEqual(await waited(application, LONG_MS, calling()), over("needsPerson"));
    await workspace(joinLine(application, { handedBack: true }));
    const done = Promise.withResolvers<void>();
    const request = going.through(application, () => done.promise);
    assert.deepEqual(await waited(application, LONG_MS, calling()), over("inLine"));
    // Its place came, and its run is not kept yet.
    now.chains.add(application);
    assert.deepEqual(await waited(application, 1, calling()), STILL);
    done.resolve();
    await request;
  }),
);

void test(
  "one that needs the person before any turn, or after they stopped it, says so",
  LIMIT,
  () =>
    inWorkspace(async (workspace) => {
      const { application, waited } = await scene(workspace);
      assert.deepEqual(await waited(application, LONG_MS, calling()), over("idle"));
      await workspace(changeStatus(application, "needs_you"));
      assert.deepEqual(await waited(application, LONG_MS, calling()), over("needsPerson"));
      const run = await workspace(startRun(application, "codex"));
      await workspace(endRun(run, "ended", { kind: "ended", reason: "tookControl" }));
      assert.deepEqual(await waited(application, LONG_MS, calling()), over("needsPerson"));
      await workspace(setSettled(application, true));
      assert.deepEqual(await waited(application, LONG_MS, calling()), over("idle"));
    }),
);

void test("one that goes on by itself once a limit resets waits for its turn", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const { application, waited } = await scene(workspace);
    const run = await workspace(startRun(application, "codex"));
    const resetsAt = new Date(Date.now() + 3_600_000).toISOString();
    const said = "You've hit your session limit";
    await workspace(endRun(run, "failed", { kind: "ended", reason: "usageLimit", said, resetsAt }));
    assert.deepEqual(await waited(application, LONG_MS, calling()), over("needsPerson"));
    assert.equal(await workspace(waitForReset(application, run)), true);
    assert.deepEqual(await waited(application, LONG_MS, calling()), over("inLine"));
  }),
);

void test(
  "a wait ends with its time, its call, the turn that asked and the person's switch",
  LIMIT,
  () =>
    inWorkspace(async (workspace) => {
      const { application, turn, now, waited, looked } = await scene(workspace);
      assert.deepEqual(await waited(application + 40, 1, calling()), over("idle"));
      await workspace(startRun(application, "codex"));
      assert.deepEqual(await waited(application, 1, calling()), STILL);
      const call = new AbortController();
      const ends = [
        () => call.abort(),
        () => {
          now.allowed = false;
        },
        () => {
          now.allowed = true;
          turn.abort();
        },
      ];
      for (const end of ends) {
        now.allowed = true;
        const waits = waited(application, LONG_MS, call.signal.aborted ? calling() : call.signal);
        await looked(3);
        end();
        assert.deepEqual(await waits, STILL);
      }
    }),
);
