// Codex as the harness of one turn: the probe, then a locked thread on the model the probe found,
// then the turn. The probe's Codex stops before the locked one starts (ARCHITECTURE §3.4).
import { Effect } from "effect";
import type { Harness, HarnessTurn } from "../harness.ts";
import { lockedAnswer, probeLaunchArguments } from "./lockdown.ts";
import { makeCodexClient } from "./client.ts";
import { startCodex } from "./process.ts";
import { pinnedCodex, probeCodex } from "./probe.ts";
import { type LockedCodex, runTurn, startLockedCodex } from "./session.ts";

/** The Codex a person's run uses: the program, its environment, and a provider they confirmed. */
export type CodexSetup = Pick<LockedCodex, "program" | "env" | "confirmedProvider">;

/** The model the person's Codex runs, from a probe that starts no thread. */
const modelFor = (codex: CodexSetup, cwd: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* pinnedCodex(codex.program, codex.env);
      const args = probeLaunchArguments();
      const transport = yield* startCodex({ program: codex.program, args, cwd, env: codex.env });
      return yield* probeCodex(yield* makeCodexClient(transport, lockedAnswer), cwd);
    }),
  );

const lockedTurn = (codex: CodexSetup, turn: HarnessTurn) =>
  Effect.scoped(
    Effect.gen(function* () {
      const model = yield* modelFor(codex, turn.cwd);
      const { client, threadId } = yield* startLockedCodex({ ...codex, ...turn, model });
      return yield* runTurn(client, threadId, turn.task, turn.said);
    }),
  );

/** Codex as a harness: each turn probes the person's Codex, then runs locked down. */
export const codexHarness = (codex: CodexSetup) => {
  const harness: Harness<Effect.Error<ReturnType<typeof lockedTurn>>> = {
    runTurn: (turn) => lockedTurn(codex, turn),
  };
  return harness;
};
