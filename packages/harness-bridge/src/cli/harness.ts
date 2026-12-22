// Claude Code, Antigravity, Grok Build and Kiro behind the one interface every harness has.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import type { Harness } from "../harness.ts";
import { acpCliModels, runAcpCli } from "./acp.ts";
import { claudeModels, runClaude } from "./claude.ts";
import { grokModels, runGrok } from "./grok.ts";
import {
  CliFailure,
  cliModelOf,
  type CliModel,
  type CliProvider,
  type CliSetup,
} from "./provider.ts";

const modelsOf = (
  provider: CliProvider,
  setup: CliSetup,
  cwd: string,
): Effect.Effect<readonly CliModel[], CliFailure> => {
  if (provider === "claude") return claudeModels(setup, cwd);
  if (provider === "grok") return grokModels(setup, cwd);
  return acpCliModels(provider, setup, cwd);
};

/** The models `provider` offers the person who is signed in, read in a folder removed after. */
export const inspectCli = (provider: CliProvider, setup: CliSetup | undefined, runs: string) =>
  setup === undefined
    ? Effect.fail(new CliFailure({ provider, step: "missing" }))
    : Effect.scoped(
        Effect.acquireRelease(
          Effect.promise(() => mkdtemp(join(runs, "cli-"))),
          (dir) => Effect.promise(() => rm(dir, { recursive: true, force: true })),
        ).pipe(
          Effect.flatMap((cwd) => modelsOf(provider, setup, cwd)),
          Effect.map((models) => models.map(({ id, name }) => ({ id: `${provider}/${id}`, name }))),
        ),
      );

/** The harness of the model `id` names, such as `claude/opus`, or undefined for no such provider. */
export function cliHarness(
  setupOf: (provider: CliProvider) => CliSetup | undefined,
  id: string,
): Harness<CliFailure> | undefined {
  const chosen = cliModelOf(id);
  if (!chosen) return undefined;
  const { provider, model } = chosen;
  const failed = (step: string) => Effect.fail(new CliFailure({ provider, step }));
  return {
    runTurn: (turn) => {
      const setup = setupOf(provider);
      if (!setup) return failed("missing");
      if (provider === "claude") return runClaude(setup, turn, model);
      if (provider === "grok") return runGrok(setup, turn, model);
      return runAcpCli(provider, setup, turn, model);
    },
    // Only Claude Code hands over the addresses its search listed, which a search turn needs.
    runSearch: (turn) => {
      const setup = setupOf(provider);
      if (!setup) return failed("missing");
      return provider === "claude" ? runClaude(setup, turn, model) : failed("link");
    },
  };
}
