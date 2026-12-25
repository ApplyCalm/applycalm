// Journey C turns after Approve CV: prepared pack on job-board-only routes (C1) and email draft on
// email routes (C2). Neither turn opens or touches the browser tab.
import { cvFileShown } from "@applycalm/core/approved-files";
import { recordedJob } from "@applycalm/core/fit";
import { latestEmailDraft, mailtoUrl } from "@applycalm/core/pack";
import { sinceCard } from "@applycalm/core/page-waits";
import type { RunEvent } from "@applycalm/core/run-events";
import { runsOf } from "@applycalm/core/runs";
import { listSavedAnswers } from "@applycalm/core/saved-answers";
import { emailTurn, packTurn } from "@applycalm/harness-bridge/tools/job-task";
import { startEmailTools, startPackTools } from "@applycalm/harness-bridge/tools/server";
import { Effect } from "effect";
import type { NextTurns } from "./job-next.ts";
import { jobCopies } from "./one-at-a-time.ts";
import { atOnce } from "./job-mentions.ts";
import { readyAfterSite, toldAfterSiteTo } from "./job-told.ts";
import type { TurnScope, TurnTools } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

/** Approved CV file recorded for `application`, dying if called before Approve CV. */
const approvedFile = (application: number) =>
  Effect.gen(function* () {
    const events = sinceCard(yield* runsOf(application));
    const approved = events.findLast((event) => event.kind === "tailorApproved");
    if (approved?.kind !== "tailorApproved")
      return yield* Effect.die(new Error(`Application ${application} has no approved CV.`));
    return cvFileShown(approved.file);
  });

/**
 * What a turn after Approve CV tells, read before its run starts: the job, the approved CV, and the
 * pack or draft `keptOf` finds kept, as a message after it starts the turn again. What the person
 * wrote, the turn reads once at work.
 */
const approvedData = <K>(
  folder: string,
  application: number,
  keptOf: (events: readonly RunEvent[]) => K | null,
) =>
  Effect.gen(function* () {
    const job = yield* recordedJob(folder, application);
    const cv = yield* approvedFile(application);
    // What was made for an earlier CV is over, so the agent hears nothing of it.
    const events = sinceCard(yield* runsOf(application));
    return { job, cv, kept: keptOf(events) };
  });

/** The pack kept for the application, or null. */
const keptPack = (events: readonly RunEvent[]) => {
  const pack = events.findLast((event) => event.kind === "pack");
  return pack?.kind === "pack" ? { answers: pack.answers, note: pack.note } : null;
};

/** The email draft kept for the application, or null. */
const keptDraft = (events: readonly RunEvent[]) => {
  const draft = events.findLast((event) => event.kind === "emailDraft");
  return draft?.kind === "emailDraft"
    ? { to: draft.to, subject: draft.subject, body: draft.body }
    : null;
};

/**
 * The prepared-pack turn for a job-board-only application (PRD, Journey C1). It reads the saved
 * answers and what the person wrote once it is at work, as the reader may take seconds.
 */
export async function packTurnScope(
  next: NextTurns,
  application: number,
  link: string,
): Promise<TurnScope> {
  const data = await next.workspace(approvedData(next.folder, application, keptPack));
  const tools = ({ run, threads }: TurnTools) =>
    startPackTools({ folder: next.folder, run, threads }, () => next.changed(application));
  const saved = Effect.map(listSavedAnswers, (all) =>
    all.map(({ question, answer, language }) => ({ question, answer, language })),
  );
  // An answer the person removed or changed while the reader read is not told, and so for what
  // they mentioned.
  const turn = async (signal: AbortSignal) => {
    const { told, now } = await readyAfterSite(next, application, signal);
    const last = Effect.gen(function* () {
      return { savedAnswers: yield* saved, ...(yield* now) };
    });
    const savedAnswers = await next.workspace(saved);
    return packTurn({ ...data, ...told, savedAnswers }, signal, async () =>
      next.workspace(atOnce(last)),
    );
  };
  return { application, link, turn, tools };
}

/** The email-draft turn for an email-only application (PRD, Journey C2). */
export async function emailTurnScope(
  next: NextTurns,
  application: number,
  link: string,
): Promise<TurnScope> {
  const data = await next.workspace(approvedData(next.folder, application, keptDraft));
  const tools = ({ run, threads }: TurnTools) =>
    startEmailTools({ folder: next.folder, run, threads }, () => next.changed(application));
  const turn = async (signal: AbortSignal) =>
    emailTurn({ ...data, ...(await toldAfterSiteTo(next, application, signal)) });
  return { application, link, turn, tools };
}

/** Result of opening a saved email draft in the user's mail app. */
export interface OpenEmailResult {
  /** True when the body was copied to the clipboard because the mailto URI exceeded OS limits. */
  readonly bodyCopied: boolean;
}

/**
 * Opens application `id`'s latest stored email draft in the user's mail app via a strictly
 * validated RFC 6068 `mailto:` URL built from SQLite (never trusting renderer-supplied text).
 * If the body had to be omitted to stay under OS URL limits, copies the body to the clipboard first.
 */
export async function openEmailDraft(
  workspace: Workspace,
  id: number,
  openExternal: (url: string) => Promise<void>,
  copyText?: (text: string) => void | Promise<void>,
): Promise<OpenEmailResult> {
  return jobCopies.inTurn(async () => {
    const draft = await workspace(latestEmailDraft(id));
    if (draft === undefined) throw new Error(`Application ${id} has no saved email draft.`);
    const { url, bodyOmitted } = mailtoUrl(draft);
    const bodyCopied = bodyOmitted && copyText !== undefined;
    if (bodyCopied) await copyText(draft.body);
    await openExternal(url);
    return { bodyCopied };
  });
}
