// Codex as the harness of one turn: the probe, then a locked thread on the model the probe found,
// then the turn. The probe's Codex stops before the locked one starts (ARCHITECTURE §3.4). A
// search turn runs the same way on a thread that only searches the web (§3.3).
import { Effect } from "effect";
import type { Harness, HarnessTurn, SearchTurn } from "../harness.ts";
import { lockedAnswer, probeLaunchArguments, taskWith } from "./lockdown.ts";
import { makeCodexClient } from "./client.ts";
import { hearingLimits } from "./limits.ts";
import { startCodex } from "./process.ts";
import { codexInstalled, probeCodex } from "./probe.ts";
import {
  type LockedCodex,
  runTurn,
  startLockedCodex,
  startOwnSetupCodex,
  startSearchCodex,
  turnParamsFor,
  turnStartParams,
} from "./session.ts";
import { codexUsage } from "./usage.ts";
import { AccountAnswer } from "./provider.ts";
import { besidesTyped, type ChosenTraits, offeredChoice, type TurnChoice } from "./traits.ts";
import { isTyped, namesModels, typedSettings } from "./typed.ts";

/**
 * The Codex a person's run uses: the program, its environment and launch arguments, confirmed
 * provider, mode, and the model, effort and speed chosen in Settings.
 */
export type CodexSetup = Pick<
  LockedCodex,
  "program" | "env" | "args" | "confirmedProvider" | "ownSetup"
> &
  ChosenTraits & { readonly model?: string | undefined };

/** The model the person's Codex runs and whose key pays, from a probe that starts no thread. */
const modelFor = (codex: CodexSetup, cwd: string, withPictures = false) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* codexInstalled(codex.program, codex.env);
      const args = probeLaunchArguments(codex.args);
      const typed = typedSettings(codex.args ?? []);
      // A model the person's arguments name is the one Codex reads as configured.
      const picked = isTyped(typed, "model") ? undefined : codex.model;
      // ApplyCalm's own catalog says nothing of a model of theirs, so Codex's list does.
      const asksPictures = withPictures && (codex.ownSetup === true || namesModels(typed));
      const transport = yield* startCodex({ program: codex.program, args, cwd, env: codex.env });
      const client = yield* makeCodexClient(transport, lockedAnswer);
      const model = yield* probeCodex(client, cwd, picked, asksPictures);
      const { account } = yield* client.request("account/read", {}, AccountAnswer);
      return { model, ...(account?.type === "apiKey" ? { ownKey: true as const } : {}) };
    }),
  );

/** The person's own setup has no locked catalog to check against, so Codex checks the choice. */
const asChosen = ({ effort, serviceTier }: ChosenTraits): TurnChoice => ({
  ...(effort === undefined ? {} : { effort }),
  ...(serviceTier === undefined ? {} : { serviceTier }),
});

const startFor = (run: LockedCodex, chosen: ChosenTraits) =>
  run.ownSetup === true
    ? Effect.map(startOwnSetupCodex(run), (started) => ({ ...started, choice: asChosen(chosen) }))
    : Effect.map(startLockedCodex(run), ({ traits, ...started }) => ({
        ...started,
        choice: offeredChoice(traits, chosen),
      }));

const runCodexTurn = (codex: CodexSetup, turn: HarnessTurn) =>
  Effect.scoped(
    Effect.gen(function* () {
      const uses = yield* modelFor(codex, turn.cwd, (turn.pictures?.length ?? 0) > 0);
      const { effort, serviceTier, ...setup } = codex;
      const chosen = besidesTyped({ effort, serviceTier }, codex.args);
      const started = yield* startFor({ ...setup, ...turn, model: uses.model }, chosen);
      const { client } = started;
      const told = { ...turn, task: taskWith(turn, codex) };
      const work = runTurn(client, turnParamsFor(started, told), turn);
      return yield* hearingLimits(client, turn.limits, work, codexUsage(turn.usage, uses));
    }),
  );

// A search turn is locked down for everyone: the person's own setup is for the turns after it, as
// the owner chose on 2026-12-08.
const runCodexSearch = (codex: CodexSetup, turn: SearchTurn) =>
  Effect.scoped(
    Effect.gen(function* () {
      const uses = yield* modelFor(codex, turn.cwd);
      const { effort, serviceTier, ...setup } = codex;
      const started = yield* startSearchCodex({ ...setup, ...turn, model: uses.model });
      const chosen = besidesTyped({ effort, serviceTier }, codex.args);
      const choice = offeredChoice(started.traits, chosen);
      const task = taskWith(turn, codex.args === undefined ? {} : { args: codex.args });
      const params = turnStartParams(started.threadId, task, choice);
      const { client } = started;
      const work = runTurn(client, params, turn);
      return yield* hearingLimits(client, turn.limits, work, codexUsage(turn.usage, uses));
    }),
  );

// A search fails in the ways a turn does.
type CodexFailure = Effect.Error<ReturnType<typeof runCodexTurn>>;

/** Codex as a harness: each turn probes the person's Codex, then runs locked down by default. */
export const codexHarness = (codex: CodexSetup) => {
  const harness: Harness<CodexFailure> = {
    runTurn: (turn) => runCodexTurn(codex, turn),
    runSearch: (turn) => runCodexSearch(codex, turn),
  };
  return harness;
};
