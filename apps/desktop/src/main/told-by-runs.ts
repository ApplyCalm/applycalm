// What a run tells of its provider's setup: that its tool is missing or signed out, or that it
// worked. The app keeps it beside the checks' answers, so the page can warn with no check of its own.
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { CodexNotFound, CodexSignedOut } from "@applycalm/harness-bridge/codex/probe";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { AcpFailure } from "@applycalm/harness-bridge/opencode/harness";
import { PiFailure } from "@applycalm/harness-bridge/pi/harness";
import { Effect } from "effect";
import type { Trouble } from "../shared/known-providers.ts";
import type { ProviderId } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import type { CliCatalogs } from "./cli-catalog.ts";
import { runAccount } from "./codex-accounts.ts";
import { providerOf } from "./heard-limits.ts";
import type { PickedCodex } from "./import-harness.ts";
import type { JobRunOptions } from "./job-run.ts";
import type { KnownStore } from "./known-providers.ts";

const isTool = (error: unknown) =>
  error instanceof CliFailure || error instanceof PiFailure || error instanceof AcpFailure;

/** What `error` says of the setup: why it can't run, that it works, or nothing. */
function toldIn(error: unknown): Trouble | "works" | undefined {
  if (error instanceof CodexNotFound) return "missing";
  if (error instanceof CodexSignedOut) return "signedOut";
  if (!isTool(error) && !(error instanceof CodexTurnFailed)) return undefined;
  // Only an AI the person is signed in to counts their usage.
  if (error.limit !== undefined) return "works";
  if (!isTool(error)) return undefined;
  if (error.step === "missing") return "missing";
  return error.step === "sign-in" ? "signedOut" : undefined;
}

/** The company whose key Pi or OpenCode needs for the model `picked`. */
const vendorIn = (picked: PickedCodex | undefined) =>
  (picked?.piModel ?? picked?.openCode?.model)?.split("/")[0];

interface Telling extends Pick<JobRunOptions, "harness"> {
  readonly settings: () => Settings;
  /** `data` is the folder that holds the homes of the Codex accounts. */
  readonly providers: {
    readonly data: string;
    readonly known: Pick<KnownStore, "running">;
    /** Hears that a run worked on an account, so someone is signed in to it. */
    readonly answered: (provider: ProviderId, account: string | null) => Promise<void>;
    readonly cliCatalog: Pick<CliCatalogs, "forget">;
  };
}

/** `setup`, each of whose harnesses tells how its turns fared of the setup they ran with. */
export function tellsOfRuns<T extends Telling>(setup: T): T {
  const { settings, providers } = setup;
  const { known, cliCatalog } = providers;
  const harness: JobRunOptions["harness"] = (confirmed, ownSetup, picked, of) => {
    const made = setup.harness(confirmed, ownSetup, picked, of);
    const provider = providerOf(picked);
    const account =
      picked === undefined ? runAccount(providers.data, settings()).id : (picked.account ?? null);
    const told = <A>(turn: Effect.Effect<A, unknown>) =>
      Effect.suspend(() => {
        const run = known.running(provider, account, vendorIn(picked));
        const worked = async () => {
          run.worked();
          await providers.answered(provider, account);
        };
        const failed = async (error: unknown) => {
          const says = toldIn(error);
          if (says === undefined) return;
          if (says === "works") return worked();
          run.refused(says);
          // Its list of models in memory would say for minutes that the person is signed in.
          cliCatalog.forget(account ?? provider);
        };
        return turn.pipe(
          Effect.tap((ended) => (ended === "completed" ? Effect.promise(worked) : Effect.void)),
          Effect.tapError((error) => Effect.promise(() => failed(error))),
        );
      });
    return {
      runTurn: (turn) => told(made.runTurn(turn)),
      runSearch: (turn) => told(made.runSearch(turn)),
    };
  };
  return { ...setup, harness };
}
