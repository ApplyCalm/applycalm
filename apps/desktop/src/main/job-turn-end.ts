// How the turn of a job's run ended, as the run keeps it (ARCHITECTURE §5): done, stopped by the
// person, refused by Codex with CV import's reason, or waiting for the person's word on a provider.
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { RunEndReason, type RunEndNote } from "@applycalm/core/run-events";
import { Cause, Exit, Option, Schema } from "effect";
import { type ConfirmedProvider, reasonOf } from "./cv-import-run.ts";

export type TurnEnd =
  | { readonly state: "ended"; readonly note?: RunEndNote }
  | {
      readonly state: "failed";
      readonly note: RunEndNote;
      /** The provider the person's Codex sends runs to, which the person may confirm. */
      readonly provider?: ConfirmedProvider;
    };

const isRunEndReason = Schema.is(RunEndReason);

// The lockdown asks only when the person's settings name a provider, by name or by address.
const providerLabel = ({ name, address }: ConfirmedProvider) => address ?? name ?? "";

/** What a failed turn keeps. An error of the app's own is no reason, and rises. */
function failedWith(error: unknown): TurnEnd {
  if (error instanceof ProviderNotConfirmed) {
    const provider = { name: error.name, address: error.address };
    return {
      state: "failed",
      note: { kind: "provider", provider: providerLabel(provider) },
      provider,
    };
  }
  const reason = reasonOf(error);
  if (!isRunEndReason(reason)) throw error;
  return { state: "failed", note: { kind: "ended", reason } };
}

/**
 * The run's end for the turn that ended as `exit`, with Codex's word for how, such as completed.
 * An interrupt is the person's Stop when `byPerson`, and otherwise the app's, for another turn.
 */
export function turnEnd(
  exit: Exit.Exit<string, unknown>,
  { byPerson }: { readonly byPerson: boolean } = { byPerson: false },
): TurnEnd {
  if (Exit.isSuccess(exit)) {
    return exit.value === "completed"
      ? { state: "ended" }
      : { state: "failed", note: { kind: "ended", reason: "stopped" } };
  }
  if (Cause.hasInterruptsOnly(exit.cause)) {
    return byPerson
      ? { state: "ended", note: { kind: "ended", reason: "byPerson" } }
      : { state: "failed", note: { kind: "ended", reason: "stopped" } };
  }
  const error = Cause.findErrorOption(exit.cause);
  if (Option.isSome(error)) return failedWith(error.value);
  throw Cause.squash(exit.cause);
}
