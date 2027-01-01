// What the workspace keeps of an application whose page the person opens, or whose turn is due.
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { shownAnswerFiles } from "@applycalm/core/answer-files";
import {
  ApplicationNotFound,
  lastMovedToApplied,
  listApplications,
} from "@applycalm/core/applications";
import { type Attention, attentionOf, isHold } from "@applycalm/core/attention";
import { shownMessages, takesPictures } from "@applycalm/core/attachments";
import { listCvs } from "@applycalm/core/cvs";
import { dueTurn, jobFit } from "@applycalm/core/fit";
import { listKin } from "@applycalm/core/forks";
import { helpersOf } from "@applycalm/core/helpers";
import { canClear, clearsOf } from "@applycalm/core/message-clear";
import { suggestedAt, suggestedOutside } from "@applycalm/core/message-reads";
import { lastWord } from "@applycalm/core/page-waits";
import { leftOver } from "@applycalm/core/resume";
import { runsOf, type StoredRun } from "@applycalm/core/runs";
import { stepModeOf } from "@applycalm/core/step-modes";
import { Effect } from "effect";
import { cvsOfJob } from "./job-cvs.ts";
import { knownNames, withLookedNames, withWriters } from "./looked-names.ts";

/** What of `waits` no card of the application may ask, so its row and its header say it (Next 886). */
function standsFor(waits: Attention | undefined, runs: readonly StoredRun[], cvs: number) {
  if (waits === undefined || isHold(waits)) return undefined;
  const { kind } = waits;
  // Its last run noted that there was no CV, and there is one now.
  if (kind === "agent" && cvs > 0 && lastWord(runs.at(-1)?.events ?? [])?.kind === "noCv")
    return "again" as const;
  if (waits.gone !== undefined) return waits.gone === "site" ? ("siteAgain" as const) : waits.gone;
  return kind === "failed" || kind === "agent" || kind === "form" ? kind : undefined;
}

/** The application `id` as stored, and its runs, the first first. */
export const storedJob = (id: number) =>
  Effect.gen(function* () {
    const all = yield* listApplications;
    const found = all.find((application) => application.id === id);
    if (found === undefined) return yield* new ApplicationNotFound({ id });
    const names = knownNames(all, yield* listKin);
    const kept = yield* runsOf(id);
    const runs = kept.map((run) => ({ ...run, events: withLookedNames(run.events, names) }));
    const due = yield* dueTurn(id);
    const left = yield* leftOver(id);
    const messages = withWriters(yield* shownMessages(id), names);
    const picked = yield* agentChoiceOf(id);
    const mode = yield* stepModeOf(id);
    const suggested = yield* suggestedAt(id);
    const outside = yield* suggestedOutside(id);
    const needs = standsFor(yield* attentionOf(id), kept, (yield* listCvs).length);
    return {
      application: found,
      appliedAt: yield* lastMovedToApplied(id),
      runs,
      helpers: yield* helpersOf(id),
      fit: yield* jobFit(id),
      cvs: yield* cvsOfJob(runs),
      due,
      left,
      messages,
      clears: yield* clearsOf(id),
      canClear: yield* canClear(id),
      answerFiles: yield* shownAnswerFiles(id),
      takesPictures: yield* takesPictures(id),
      picked,
      ...(needs === undefined ? {} : { needs }),
      ...(mode === undefined ? {} : { stepMode: mode }),
      ...(suggested === undefined ? {} : { suggestedAt: suggested }),
      ...(outside ? { suggestedOutside: true as const } : {}),
    };
  });
export type StoredJob = Effect.Success<ReturnType<typeof storedJob>>;
