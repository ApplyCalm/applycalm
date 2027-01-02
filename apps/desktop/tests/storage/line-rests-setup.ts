// The line whose entries rest while their AI account is at its usage limit, for the tests of it.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { AFTER_RESET_MS } from "../../src/main/limit-watch.ts";
import { lineRests } from "../../src/main/line-rests.ts";
import { agentUsed, choiceOfShown, runAgent } from "../../src/main/run-agent.ts";
import { watchSignIns } from "../../src/main/signed-out.ts";
import type { StandIns } from "../../src/main/stand-in.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { KnownProviders } from "../../src/shared/known-providers.ts";
import { lineOf } from "./job-line-setup.ts";
import { CODEX, inHours, servicesOf } from "./stand-in-setup.ts";

interface Timer {
  readonly look: () => void;
  readonly ms: number;
}

/** `workspace` as it was `ago` hours before now. */
export const before =
  (workspace: Workspace, ago: number): Workspace =>
  (effect) =>
    workspace(
      TestClock.setTime(Date.parse(inHours(-ago))).pipe(
        Effect.andThen(effect),
        Effect.provide(TestClock.layer()),
      ),
    );

/** A run of `application` on `agent` that ended at a limit with no time. */
export async function metUntimed(workspace: Workspace, application: number, agent: Agent) {
  const run = await workspace(startRun(application, "codex"));
  await workspace(addRunEvent(run, agentUsed(runAgent("", CODEX, choiceOfShown(agent)))));
  await workspace(endRun(run, "failed", { kind: "ended", reason: "usageLimit" }));
}

/** What the last checks and runs said of the accounts, as the app's store holds it. */
function knownHere() {
  let known: KnownProviders = [];
  const listeners = new Set<(known: KnownProviders) => void>();
  const store = {
    byAge: () => known,
    hear: (listener: (known: KnownProviders) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  /** A check or a run answers, after which the app holds these, the newest last. */
  const tells = (...answers: KnownProviders) => {
    known = answers;
    for (const listener of listeners) listener(known);
  };
  return { store, tells };
}

/** The line of one start of the app, whose timers run out as the test says. */
export function restingLine(workspace: Workspace, more: Partial<StandIns> = {}, settings = CODEX) {
  const timers: Timer[] = [];
  const failures: unknown[] = [];
  const { store, tells } = knownHere();
  const services = servicesOf(workspace, settings, more);
  const rests = lineRests({
    ...services,
    providers: { ...services.providers, known: store },
    failed: (error) => failures.push(error),
    later: (look, ms) => {
      const timer = { look, ms };
      timers.push(timer);
      return () => void timers.splice(timers.indexOf(timer), 1);
    },
  });
  const made = lineOf(workspace, { rests });
  // As limits-ipc.ts has the line hear of each answer.
  watchSignIns(store, () => void made.line.next());
  return {
    ...made,
    rests,
    tells,
    timers,
    failures,
    /** Runs `end` as the turn of `application`, with those of `behind` in the line meanwhile. */
    endsWith: async (application: number, behind: readonly number[], end: () => Promise<void>) => {
      const over = Promise.withResolvers<void>();
      const working = made.line.up(application, {}, async () => {
        await over.promise;
        await end();
      });
      for (const one of behind) await made.ask(one);
      over.resolve();
      await working;
      // The end of the turn asked for the next one, and this waits until that is done.
      await made.line.next();
    },
    /** The one timer that waits runs out. */
    runsOut: () => {
      assert.equal(timers.length, 1);
      timers.pop()?.look();
    },
    /**
     * Until when each entry rests, "unknown" where nobody said, "signedOut" until a sign-in, and
     * undefined for one that doesn't.
     */
    says: async () =>
      (await made.line.view()).entries.map(({ rests: one }) => {
        if (one === undefined) return undefined;
        if ("signedOut" in one) return "signedOut";
        return one.told ? one.at : "unknown";
      }),
    /** Checks that one timer waits, for `at` and the few seconds after it. */
    waitsFor: (at: string) => {
      assert.equal(timers.length, 1);
      const wait = Date.parse(at) + AFTER_RESET_MS - Date.now();
      assert.ok(Math.abs((timers[0]?.ms ?? 0) - wait) < 2000);
    },
  };
}
