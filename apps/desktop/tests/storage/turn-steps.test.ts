// "Ask before each step" in a turn on a real workspace (ARCHITECTURE §4.4): where the mode is
// read, what ends a card as a no, and what the workspace keeps of it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { personsFromStart } from "@applycalm/browser-engine/owner";
import { endTurn } from "@applycalm/core/approvals";
import { askSite, runsOf, startRun } from "@applycalm/core/runs";
import type { StepMode } from "@applycalm/core/step-mode";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Fiber } from "effect";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { browserActivityOf } from "../../src/main/browser-activity.ts";
import { approvals } from "../../src/main/job-approvals.ts";
import type { Driven } from "../../src/main/job-tools.ts";
import { pickStepMode } from "../../src/main/job-step-mode.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { StepWork } from "../../src/main/step-asks.ts";
import { turnSteps } from "../../src/main/turn-steps.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { confirm, ORCHARD } from "./approved-fill.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };
// Made-up data only (AGENTS.md, rule 8).
const EMAIL: Act = { kind: "type", ref: "e1", text: "mira@example.com" };

/** A turn on a confirmed site, whose tab holds one field, with `inSettings` as the default mode. */
async function turn(workspace: Workspace, folder: string, inSettings: StepMode) {
  const { application, options } = await setup(workspace, folder, () => fakeHarness([]));
  await confirm(workspace, application, ORCHARD);
  const run = await workspace(startRun(application, "codex"));
  const settings = { mode: inSettings, looked: false };
  const [ended, taken] = [new AbortController(), new AbortController()];
  let shown = Promise.withResolvers<void>();
  const live = approvals({
    ...options,
    changed: (id) => {
      if (live.waitingApprovals(id).length > 0) shown.resolve();
    },
  });
  const typed: string[] = [];
  const act: StepWork["act"] = async (action, before) => {
    const control = { role: "textbox", name: "Email", tag: "input", inForm: true };
    const stopped = before?.({ address: ORCHARD, control });
    if (stopped !== undefined) return { refused: stopped };
    typed.push(action.kind);
    return { acted: true };
  };
  const steps = turnSteps(
    { options: { ...options, stepMode: () => settings.mode }, approvals: live },
    { application, run, cwd: "", ended: ended.signal, agent: options.agentOf(undefined) },
    () => taken.signal,
    () => settings.looked,
  )({ act, after: async (_, result) => result, inTurn: (step) => step() });
  return {
    application,
    run,
    live,
    typed,
    settings,
    ended,
    taken,
    act: () => steps.act(EMAIL),
    /** Acts, and gives the card that waits with the agent's own wait. */
    asked: async () => {
      shown = Promise.withResolvers();
      const heard = steps.act(EMAIL);
      await shown.promise;
      const [card] = live.waitingApprovals(application);
      assert.ok(card);
      const { number } = card;
      const answer = (allowed: boolean) =>
        live.answerApproval(application, { run, number, allowed });
      return { card, heard, answer };
    },
    pick: (mode: StepMode) =>
      pickStepMode(
        { workspace, changed: options.changed },
        { application: String(application), mode },
      ),
    kept: async () =>
      (await workspace(runsOf(application)))
        .flatMap(({ events }) => events)
        .flatMap((event) => (event.kind === "approvalAnswer" ? [event.answer] : [])),
  };
}

void test("a card names the step, and the workspace keeps no word of it", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { application, asked, typed, kept } = await turn(workspace, folder, "ask");
    const { card, heard, answer } = await asked();
    const step = { does: "type", field: "Email", about: [], value: "mira@example.com" } as const;
    assert.deepEqual(card.ask, { kind: "steps", steps: [step] });
    assert.deepEqual(typed, []);
    await answer(true);
    assert.deepEqual(await heard, { acted: true });
    assert.deepEqual(await kept(), ["allowed"]);
    const saved = JSON.stringify(await workspace(storedJob(application)));
    for (const word of ["mira", "Email"]) assert.ok(!saved.includes(word), word);
  }),
);

void test("the mode of Settings holds until the person picks one for the application", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { act, asked, pick, settings, typed } = await turn(workspace, folder, "fill");
    assert.deepEqual(await act(), { acted: true });
    settings.mode = "ask";
    const first = await asked();
    await first.answer(true);
    await first.heard;
    await pick("fill");
    assert.deepEqual(await act(), { acted: true });
    settings.mode = "fill";
    await pick("ask");
    const last = await asked();
    await last.answer(true);
    await last.heard;
    assert.equal(typed.length, 4);
  }),
);

void test(
  "once the agent looked at another application, each step asks whatever the mode is",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const { act, asked, pick, settings, typed } = await turn(workspace, folder, "fill");
      await pick("fill");
      assert.deepEqual(await act(), { acted: true });
      settings.looked = true;
      // The card says why it asks, but where the person's own mode asks before each step anyway.
      for (const [mode, why, allowed, came] of [
        ["fill", true, true, { acted: true }],
        ["ask", undefined, false, { refused: "not_allowed" }],
      ] as const) {
        await pick(mode);
        const { card, heard, answer } = await asked();
        assert.ok(card.ask.kind === "steps");
        assert.equal(card.ask.afterLook, why);
        await answer(allowed);
        assert.deepEqual(await heard, came);
      }
      assert.equal(typed.length, 2);
    }),
);

void test("the page is told of the application's own mode, and of none before a pick", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { application, pick } = await turn(workspace, folder, "ask");
    assert.equal((await workspace(storedJob(application))).stepMode, undefined);
    await pick("fill");
    assert.equal((await workspace(storedJob(application))).stepMode, "fill");
  }),
);

void test("the browser's bar tells of a card that waits, in a fill and before one", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { application, asked, live } = await turn(workspace, folder, "ask");
    const fiber = Effect.runFork(Effect.as(Effect.never, ""));
    const fill: Driven = {
      run: 1,
      turnId: 7,
      owner: { ...personsFromStart(), isPersons: () => false },
    };
    const barOf = (driven: ReadonlyMap<number, Driven>) =>
      browserActivityOf(
        {
          working: new Map([[application, fiber]]),
          driven: new Map(driven),
          stoppedBy: new WeakMap(),
        },
        (id) => live.waitingApprovals(id).length > 0,
      );
    const bars = () => [barOf(new Map()), barOf(new Map([[application, fill]]))];
    const driving = { application: String(application), turnId: 7 };
    const before = bars();
    const { heard, answer } = await asked();
    const during = bars();
    await answer(true);
    await heard;
    const after = bars();
    await Effect.runPromise(Fiber.interrupt(fiber));
    assert.deepEqual(during, ["waiting", { ...driving, waits: true }]);
    assert.deepEqual(
      [before, after],
      [
        ["reading", driving],
        ["reading", driving],
      ],
    );
  }),
);

const archive = (_: number, application: number) =>
  moveApplication(application, "archived").pipe(Effect.orDie);

void test(
  "a yes after the site was taken back, or the job was archived, does nothing",
  LIMIT,
  async () => {
    const domain = new URL(ORCHARD).hostname;
    const takeBack = (run: number, application: number) =>
      askSite(run, domain).pipe(
        Effect.andThen(answerCard(application, { domain, confirmed: false })),
        Effect.orDie,
      );
    for (const meanwhile of [takeBack, archive])
      await inWorkspace(async (workspace, folder) => {
        const { application, run, asked, typed, kept } = await turn(workspace, folder, "ask");
        const { heard, answer } = await asked();
        await workspace(meanwhile(run, application));
        await answer(true);
        assert.deepEqual(await heard, { refused: "no_yes_came" });
        assert.deepEqual([typed, await kept()], [[], ["unanswered"]]);
      });
  },
);

void test(
  "the turn's end and the person's hand on the tab each end a card as a no",
  LIMIT,
  async () => {
    for (const by of ["taken", "ended"] as const)
      await inWorkspace(async (workspace, folder) => {
        const made = await turn(workspace, folder, "ask");
        const { heard } = await made.asked();
        made[by].abort();
        assert.deepEqual(await heard, { refused: "no_yes_came" }, by);
        assert.deepEqual([made.typed, made.live.waitingApprovals(made.application)], [[], []], by);
        // The turn's own end keeps the answer of a card it closed.
        if (by === "ended") await workspace(endTurn(made.run, "ended"));
        assert.deepEqual(await made.kept(), ["unanswered"], by);
      });
  },
);
