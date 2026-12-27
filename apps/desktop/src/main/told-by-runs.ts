// What a run tells of its provider's setup: that its tool is missing or signed out, or that it
// worked. The app keeps it beside the checks' answers, so the page can warn with no check of its own.
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { CodexNotFound, CodexSignedOut } from "@applycalm/harness-bridge/codex/probe";
import { Effect } from "effect";
import type { Trouble } from "../shared/known-providers.ts";
import type { Settings } from "../shared/settings.ts";
import { runAccount } from "./codex-accounts.ts";
import { providerOf } from "./heard-limits.ts";
import type { JobRunOptions } from "./job-run.ts";
import type { KnownStore } from "./known-providers.ts";

/** Why `error` says that the setup can't run, if it does. */
function troubleIn(error: unknown): Trouble | undefined {
  if (error instanceof CodexNotFound) return "missing";
  if (error instanceof CodexSignedOut) return "signedOut";
  if (!(error instanceof CliFailure)) return undefined;
  if (error.step === "missing") return "missing";
  return error.step === "sign-in" ? "signedOut" : undefined;
}

interface Telling extends Pick<JobRunOptions, "harness"> {
  readonly settings: () => Settings;
  /** `data` is the folder that holds the homes of the Codex accounts. */
  readonly providers: {
    readonly data: string;
    readonly known: Pick<KnownStore, "refused" | "worked">;
  };
}

/** `setup`, each of whose harnesses tells how its turns fared of the setup they ran with. */
export function tellsOfRuns<T extends Telling>(setup: T): T {
  const { settings, providers } = setup;
  const { known } = providers;
  const harness: JobRunOptions["harness"] = (confirmed, ownSetup, picked, of) => {
    const made = setup.harness(confirmed, ownSetup, picked, of);
    const provider = providerOf(picked);
    const account =
      picked === undefined ? runAccount(providers.data, settings()).id : (picked.account ?? null);
    const told = <A>(turn: Effect.Effect<A, unknown>) =>
      turn.pipe(
        Effect.tap((ended) =>
          Effect.sync(() => {
            if (ended === "completed") known.worked(provider, account);
          }),
        ),
        Effect.tapError((error) =>
          Effect.sync(() => {
            const why = troubleIn(error);
            if (why !== undefined) known.refused(provider, account, why);
          }),
        ),
      );
    return {
      runTurn: (turn) => told(made.runTurn(turn)),
      runSearch: (turn) => told(made.runSearch(turn)),
    };
  };
  return { ...setup, harness };
}
