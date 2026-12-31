import { Effect } from "effect";
import { AcpFailure, runAcp } from "../acp/client.ts";
import type { Harness, HarnessTurn, SearchTurn } from "../harness.ts";
import { openCodeCommand } from "./lockdown.ts";
import { eligibleModels, type ModelSource } from "./models.ts";
import { ownSetupCommand } from "./own-setup.ts";
import { checkPolicy, connections, type Installation, launchFor } from "./probe.ts";

export { AcpFailure };

// OpenCode runs on the API key the person gave it, and tells thinking apart from output.
const counts = { ownKey: true, thoughtsApart: true } as const;

export function openCodeHarness(
  setup: Installation | undefined,
  choice: { readonly source: ModelSource; readonly model: string; readonly effort?: string },
  deletionFailed?: () => void,
): Harness<AcpFailure> {
  const run = (turn: HarnessTurn | SearchTurn) =>
    Effect.gen(function* () {
      const { source, model, effort } = choice;
      const provider = model.split("/")[0];
      // The owner held hosted runs pending confirmation of OpenCode's terms.
      if (source !== "direct" || !provider || !eligibleModels(source, [model], [provider]).length)
        return yield* Effect.fail(new AcpFailure({ step: "selection" }));
      if (!setup) return yield* Effect.fail(new AcpFailure({ step: "missing" }));
      yield* checkPolicy;
      const launch = launchFor(setup, turn.cwd, source);
      const { keys, keyless } = yield* connections(launch, turn.cwd);
      if ("found" in turn && !keyless)
        return yield* Effect.fail(new AcpFailure({ step: "tinyfish" }));
      if (!keys.includes(provider)) return yield* Effect.fail(new AcpFailure({ step: "sign-in" }));
      // OpenCode reuses the agent's system prompt when it asks for a conversation summary.
      const prompt = turn.compactPrompt
        ? [
            turn.prompt,
            "Only when summarizing the conversation for context compaction:",
            turn.compactPrompt,
          ].join("\n")
        : turn.prompt;
      const command = yield* Effect.tryPromise({
        try: () =>
          "server" in turn && setup.ownSetup === true
            ? ownSetupCommand(setup, { ...turn, prompt }, model)
            : openCodeCommand(launch, { ...turn, prompt }, model),
        catch: () => new AcpFailure({ step: "config" }),
      });
      const end = yield* runAcp({ ...command, effort, counts }, turn, model, deletionFailed);
      if (end !== "completed") return yield* Effect.fail(new AcpFailure({ step: "prompt" }));
      return end;
    });
  return { runTurn: run, runSearch: run };
}
