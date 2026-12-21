// Codex as the harness of one turn: when a model is already chosen or ownSetup is enabled, one
// app-server checks sign-in and runs the turn; otherwise a probe finds the model first and stops
// before the locked server starts (ARCHITECTURE §3.4). Search turns always run locked (§3.3).
import { Effect } from "effect";
import type { Harness, HarnessTurn, SearchTurn } from "../harness.ts";
import { lockedAnswer, ownSetupLaunchArguments, probeLaunchArguments } from "./lockdown.ts";
import { CLIENT_INFO, initialize, makeCodexClient } from "./client.ts";
import { startCodex } from "./process.ts";
import { checkAccount, codexInstalled, probeCodex, resolveModel } from "./probe.ts";
import {
  type LockedCodex,
  openOwnSetupThread,
  runTurn,
  startLockedCodex,
  startSearchCodex,
  turnParamsFor,
  turnStartParams,
} from "./session.ts";
import { type ChosenTraits, offeredChoice, type TurnChoice } from "./traits.ts";

/**
 * The Codex a person's run uses: the program, its environment, confirmed provider, mode, and the
 * model, effort and speed chosen in Settings.
 */
export type CodexSetup = Pick<LockedCodex, "program" | "env" | "confirmedProvider" | "ownSetup"> &
  ChosenTraits & { readonly model?: string | undefined };

/** The model the person's Codex runs, from a probe that starts no thread. */
const modelFor = (codex: CodexSetup, cwd: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const args = probeLaunchArguments();
      const transport = yield* startCodex({ program: codex.program, args, cwd, env: codex.env });
      const client = yield* makeCodexClient(transport, lockedAnswer);
      return yield* probeCodex(client, cwd, codex.model, false);
    }),
  );

/** The person's own setup has no locked catalog to check against, so Codex checks the choice. */
const asChosen = ({ effort, serviceTier }: ChosenTraits): TurnChoice => ({
  ...(effort === undefined ? {} : { effort }),
  ...(serviceTier === undefined ? {} : { serviceTier }),
});

/** Runs an own-setup turn on a single Codex app-server (check sign-in, model, provider, thread). */
const startOwnSetupSingle = (codex: CodexSetup, turn: HarnessTurn) =>
  Effect.gen(function* () {
    const transport = yield* startCodex({
      program: codex.program,
      args: ownSetupLaunchArguments(),
      cwd: turn.cwd,
      env: codex.env,
    });
    const client = yield* makeCodexClient(transport, lockedAnswer);
    yield* initialize(client, CLIENT_INFO);
    yield* checkAccount(client, turn.cwd);
    const model = yield* resolveModel(
      client,
      turn.cwd,
      codex.model,
      (turn.pictures?.length ?? 0) > 0,
    );
    const threadId = yield* openOwnSetupThread(client, {
      ...turn,
      model,
      ...(codex.confirmedProvider === undefined
        ? {}
        : { confirmedProvider: codex.confirmedProvider }),
    });
    return { client, threadId, choice: asChosen(codex) };
  });

const startLockedFor = (codex: CodexSetup, turn: HarnessTurn) =>
  Effect.gen(function* () {
    const chosen = codex.model?.trim() ?? "";
    const model = chosen !== "" ? chosen : yield* modelFor(codex, turn.cwd);
    const { effort, serviceTier, ...setup } = codex;
    const { traits, ...started } = yield* startLockedCodex(
      { ...setup, ...turn, model },
      chosen !== "",
    );
    return { ...started, choice: offeredChoice(traits, { effort, serviceTier }) };
  });

const runCodexTurn = (codex: CodexSetup, turn: HarnessTurn) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* codexInstalled(codex.program, codex.env);
      const started =
        codex.ownSetup === true
          ? yield* startOwnSetupSingle(codex, turn)
          : yield* startLockedFor(codex, turn);
      return yield* runTurn(started.client, turnParamsFor(started, turn), turn);
    }),
  );

// A search turn is locked down for everyone: the person's own setup is for the turns after it, as
// the owner chose on 2026-12-08.
const runCodexSearch = (codex: CodexSetup, turn: SearchTurn) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* codexInstalled(codex.program, codex.env);
      const chosen = codex.model?.trim() ?? "";
      const model = chosen !== "" ? chosen : yield* modelFor(codex, turn.cwd);
      const { effort, serviceTier, ...setup } = codex;
      const started = yield* startSearchCodex({ ...setup, ...turn, model }, chosen !== "");
      const choice = offeredChoice(started.traits, { effort, serviceTier });
      const params = turnStartParams(started.threadId, turn.task, choice);
      return yield* runTurn(started.client, params, turn);
    }),
  );

// A search fails in the ways a turn does.
type CodexFailure = Effect.Error<ReturnType<typeof runCodexTurn>>;

/** Codex as a harness: runs locked down by default, reusing binary metadata and one server when possible. */
export const codexHarness = (codex: CodexSetup) => {
  const harness: Harness<CodexFailure> = {
    runTurn: (turn) => runCodexTurn(codex, turn),
    runSearch: (turn) => runCodexSearch(codex, turn),
  };
  return harness;
};
