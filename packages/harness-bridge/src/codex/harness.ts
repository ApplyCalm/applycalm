// Codex as the harness of one turn: the probe, then a locked thread on the model the probe found,
// then the turn. The probe's Codex stops before the locked one starts (ARCHITECTURE §3.4).
import { Effect } from "effect";
import type { Harness, HarnessTurn } from "../harness.ts";
import { lockedAnswer, probeLaunchArguments } from "./lockdown.ts";
import { makeCodexClient } from "./client.ts";
import { startCodex } from "./process.ts";
import { codexInstalled, probeCodex } from "./probe.ts";
import { type LockedCodex, runTurn, startLockedCodex, startOwnSetupCodex } from "./session.ts";

/** The Codex a person's run uses: the program, its environment, confirmed provider, model, and mode. */
export type CodexSetup = Pick<LockedCodex, "program" | "env" | "confirmedProvider" | "ownSetup"> & {
  readonly model?: string | undefined;
};

/** The model the person's Codex runs, from a probe that starts no thread. */
const modelFor = (codex: CodexSetup, cwd: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* codexInstalled(codex.program, codex.env);
      const args = probeLaunchArguments();
      const transport = yield* startCodex({ program: codex.program, args, cwd, env: codex.env });
      return yield* probeCodex(yield* makeCodexClient(transport, lockedAnswer), cwd, codex.model);
    }),
  );

const runCodexTurn = (codex: CodexSetup, turn: HarnessTurn) =>
  Effect.scoped(
    Effect.gen(function* () {
      const model = yield* modelFor(codex, turn.cwd);
      const start = codex.ownSetup === true ? startOwnSetupCodex : startLockedCodex;
      const { client, threadId } = yield* start({ ...codex, ...turn, model });
      return yield* runTurn(client, threadId, turn.task, turn.said);
    }),
  );

/** Codex as a harness: each turn probes the person's Codex, then runs locked down by default. */
export const codexHarness = (codex: CodexSetup) => {
  const harness: Harness<Effect.Error<ReturnType<typeof runCodexTurn>>> = {
    runTurn: (turn) => runCodexTurn(codex, turn),
  };
  return harness;
};
