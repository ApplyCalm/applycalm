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
import { AccountRemoved } from "./codex-accounts.ts";
import {
  type ConfirmedProvider,
  limitReached,
  providerAsked,
  providerQuestion,
  reasonOf,
  stepOf,
} from "./cv-import-run.ts";
import { turnFailure } from "./turn-ends.ts";

export type TurnEnd =
  | { readonly state: "ended"; readonly note?: RunEndNote }
  | {
      readonly state: "failed";
      readonly note: RunEndNote;
      /** The provider the person's Codex sends runs to, which the person may confirm. */
      readonly provider?: ConfirmedProvider;
    };

const isRunEndReason = Schema.is(RunEndReason);

/** What a failed turn keeps. An error of the app's own is no reason, and rises. */
function failedWith(error: unknown, closedOn?: ClosedOn): TurnEnd {
  if (error instanceof ProviderNotConfirmed) {
    const provider = providerAsked(error);
    return {
      state: "failed",
      note: providerQuestion(provider),
      provider,
    };
  }
  const limit = limitReached(error);
  if (limit !== undefined)
    return { state: "failed", note: { kind: "ended", reason: "usageLimit", ...limit } };
  if (error instanceof AccountRemoved)
    return { state: "failed", note: { kind: "ended", reason: "accountRemoved" } };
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
  if (reason === "stopped") return stoppedEnd(closedOn);
  const step = reason === "cliFailed" ? stepOf(error) : {};
  return { state: "failed", note: { kind: "ended", reason, ...step } };
}

/**
 * Who stopped a turn: the person's Stop, their Force stop after it, their Send it on a held form,
 * which stops a job link's turn, their Take control of the tab it filled in, a turn they started on
 * another application, as one is worked on at a time (PRD §2), the posting watch, which found the
 * job's posting closed (ARCHITECTURE §6.3), or the turn's own tools, at a page off the public web (§4.4, Question 77)
 * or as the page they work on crashed (§9).
 */
export type StoppedBy =
  | "byPerson"
  | "forced"
  | "sentForm"
  | "tookControl"
  | "otherApplication"
  | "postingClosed"
  | "notPublic"
  | "tabCrashed";

/** Whether `by` ended the turn before its harness did, so nothing that did after is why. */
const endsFirst = (by?: StoppedBy): by is "notPublic" | "tabCrashed" | "postingClosed" =>
  by === "notPublic" || by === "tabCrashed" || by === "postingClosed";

/**
 * Who a turn is kept as stopped by when `by` stops it, and `had`, if set, stopped it before. A
 * start on another application only makes it give way, so it keeps the reason it had (council on
 * #215). A force stop ends a turn that already stops, so only the person's own Stop, or a start on
 * another application, becomes one, and a Stop that comes later, as from a phone, leaves it one. A
 * turn its tools ended was over before any later stop, unless its posting closed meanwhile, as Try
 * again starts no turn for a closed posting, and one whose posting closed was over before any later
 * stop.
 */
export const stoppedFor = (had: StoppedBy | undefined, by: StoppedBy): StoppedBy =>
  ((had === "notPublic" || had === "tabCrashed") && by !== "postingClosed") ||
  had === "postingClosed" ||
  (by === "otherApplication" && had !== undefined) ||
  (by === "byPerson" && had === "forced") ||
  (by === "forced" && (had === "sentForm" || had === "tookControl"))
    ? had
    : by;

/**
 * The note of a turn `by` stopped. A Send it is the person's Stop, marked as sent (Next 338), and so
 * is a force stop, marked as forced.
 */
export function stopNote(by: StoppedBy): RunEndNote {
  if (by === "sentForm") return { kind: "ended", reason: "byPerson", sentForm: true };
  if (by === "forced") return { kind: "ended", reason: "byPerson", forced: true };
  return { kind: "ended", reason: by };
}

/** Whose tab a turn had as the app quit on it, which decides whether it goes on by itself (resume.ts). */
export type ClosedOn = "agent" | "person";

/** The end of a turn nothing asked to stop: `closedOn` when the app quit on it, else the harness's own. */
export const stoppedEnd = (closedOn?: ClosedOn): TurnEnd => ({
  state: "failed",
  note: {
    kind: "ended",
    reason: "stopped",
    ...(closedOn === undefined ? {} : { cutOff: closedOn }),
  },
});

/**
 * The run's end for the turn that ended as `exit`, with Codex's word for how, such as completed.
 * An interrupt is the person's when `by` names how they stopped it, the tools' when it names
 * them, and otherwise the app's, for another turn or, with `closedOn`, for its quit.
 */
export function turnEnd(
  exit: Exit.Exit<string, unknown>,
  by?: StoppedBy,
  closedOn?: ClosedOn,
): TurnEnd {
  // The tools ended the turn, or its posting closed, so neither the
  // harness finishing first nor a call that end cut off failing is why it ended (Question 77). A
  // defect still rises.
  if (endsFirst(by) && (Exit.isSuccess(exit) || !Cause.hasDies(exit.cause)))
    return { state: "ended", note: { kind: "ended", reason: by } };
  if (Exit.isSuccess(exit)) {
    return exit.value === "completed" ? { state: "ended" } : stoppedEnd(closedOn);
  }
  if (Cause.hasInterruptsOnly(exit.cause)) {
    return by === undefined ? stoppedEnd(closedOn) : { state: "ended", note: stopNote(by) };
  }
  const error = Cause.findErrorOption(exit.cause);
  if (Option.isSome(error)) return failedWith(error.value, closedOn);
  // An error whose clean-up failed too, as the save of the agent's words, arrives as two defects.
  const defects = exit.cause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect);
  if (defects.length > 1) throw turnFailure(defects);
  // Task preparation runs through Effect.promise, so a rejected CV arrives as a defect.
  const defect = Cause.squash(exit.cause);
  if (defect instanceof EntryKeptOut)
    return { state: "failed", note: { kind: "ended", reason: "excludedCv" } };
  throw defect;
}
