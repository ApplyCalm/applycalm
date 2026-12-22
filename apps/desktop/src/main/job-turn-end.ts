// How the turn of a job's run ended, as the run keeps it (ARCHITECTURE §5): done, stopped by the
// person, taken over by them or stopped as the posting closed, refused by Codex with CV import's
// reason, failed with what Codex said, or waiting for the person's word on a provider.
import { EntryKeptOut } from "@applycalm/core/cvs";
import { ModelNotInCatalog, ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { PiFailure } from "@applycalm/harness-bridge/pi/harness";
import { AcpFailure } from "@applycalm/harness-bridge/opencode/harness";
import { PicturesUnsupported } from "@applycalm/harness-bridge/codex/traits";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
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
  // A locked turn takes its model from Codex's own list, so the person picks one there (Question 105).
  if (error instanceof ModelNotInCatalog)
    return { state: "failed", note: { kind: "ended", reason: "modelNotListed" } };
  if (
    error instanceof PicturesUnsupported ||
    ((error instanceof PiFailure || error instanceof CliFailure) && error.step === "pictures")
  )
    return { state: "failed", note: { kind: "ended", reason: "picturesUnsupported" } };
  // The person reads why in Codex's own words, as T3 Code shows a provider's failure.
  if (error instanceof CodexTurnFailed)
    return { state: "failed", note: { kind: "ended", reason: "codexError", said: error.message } };
  if (error instanceof PiFailure && error.step === "link")
    return { state: "failed", note: { kind: "ended", reason: "piLink" } };
  if (error instanceof CliFailure && error.step === "link")
    return { state: "failed", note: { kind: "ended", reason: "cliLink" } };
  if (error instanceof AcpFailure && error.step === "tinyfish")
    return { state: "failed", note: { kind: "ended", reason: "tinyfishKey" } };
  const reason = reasonOf(error);
  if (!isRunEndReason(reason)) throw error;
  return { state: "failed", note: { kind: "ended", reason } };
}

/**
 * Who stopped a turn: the person's Stop, their Send it on a held form, which stops a job link's
 * turn, their Take control of the tab it filled in, a turn they started on another application,
 * as one is worked on at a time (PRD §2), the posting watch, which found the job's posting closed
 * (ARCHITECTURE §6.3), or the turn's own tools, at a page off the public web (§4.4, Question 77).
 */
export type StoppedBy =
  | "byPerson"
  | "sentForm"
  | "tookControl"
  | "otherApplication"
  | "postingClosed"
  | "notPublic";

/**
 * Who a turn is kept as stopped by when `by` stops it, and `had`, if set, stopped it before. A
 * start on another application only makes it give way, so it keeps the reason it had (council on
 * #215). A turn its tools ended off the public web was over before any later stop, unless its
 * posting closed meanwhile, as Try again starts no turn for a closed posting, and one whose
 * posting closed was over before any later stop.
 */
export const stoppedFor = (had: StoppedBy | undefined, by: StoppedBy): StoppedBy =>
  (had === "notPublic" && by !== "postingClosed") ||
  had === "postingClosed" ||
  (by === "otherApplication" && had !== undefined)
    ? had
    : by;

/** The note of a turn `by` stopped. A Send it is the person's Stop, marked as sent (Next 338). */
export const stopNote = (by: StoppedBy): RunEndNote =>
  by === "sentForm"
    ? { kind: "ended", reason: "byPerson", sentForm: true }
    : { kind: "ended", reason: by };

/**
 * The run's end for the turn that ended as `exit`, with Codex's word for how, such as completed.
 * An interrupt is the person's when `by` names how they stopped it, the tools' when it names
 * them, and otherwise the app's, for another turn.
 */
export function turnEnd(exit: Exit.Exit<string, unknown>, by?: StoppedBy): TurnEnd {
  // The tools ended the turn at a page off the public web, or its posting closed, so neither the
  // harness finishing first nor a call that end cut off failing is why it ended (Question 77). A
  // defect still rises.
  if (
    (by === "notPublic" || by === "postingClosed") &&
    (Exit.isSuccess(exit) || !Cause.hasDies(exit.cause))
  )
    return { state: "ended", note: { kind: "ended", reason: by } };
  if (Exit.isSuccess(exit)) {
    return exit.value === "completed"
      ? { state: "ended" }
      : { state: "failed", note: { kind: "ended", reason: "stopped" } };
  }
  if (Cause.hasInterruptsOnly(exit.cause)) {
    return by === undefined
      ? { state: "failed", note: { kind: "ended", reason: "stopped" } }
      : { state: "ended", note: stopNote(by) };
  }
  const error = Cause.findErrorOption(exit.cause);
  if (Option.isSome(error)) return failedWith(error.value);
  // Task preparation runs through Effect.promise, so a rejected CV arrives as a defect.
  const defect = Cause.squash(exit.cause);
  if (defect instanceof EntryKeptOut)
    return { state: "failed", note: { kind: "ended", reason: "excludedCv" } };
  throw defect;
}
