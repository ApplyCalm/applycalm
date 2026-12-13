// Journey C turns after Approve CV: prepared pack on job-board-only routes (C1) and email draft on
// email routes (C2). Neither turn opens or touches the browser tab.
import { recordedJob } from "@applycalm/core/fit";
import { toldAfterSite } from "@applycalm/core/attachments";
import { latestEmailDraft, mailtoUrl } from "@applycalm/core/pack";
import { runsOf } from "@applycalm/core/runs";
import { listSavedAnswers } from "@applycalm/core/saved-answers";
import { emailTurn, packTurn } from "@applycalm/harness-bridge/tools/job-task";
import { savedForAgent, stillSaved } from "@applycalm/harness-bridge/tools/person-reader";
import { startEmailTools, startPackTools } from "@applycalm/harness-bridge/tools/server";
import { Effect } from "effect";
import type { NextTurns } from "./job-next.ts";
import type { TurnScope, TurnTools } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

/** Approved CV file recorded for `application`, dying if called before Approve CV. */
const approvedFile = (application: number) =>
  Effect.gen(function* () {
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    const approved = events.findLast((event) => event.kind === "tailorApproved");
    if (approved?.kind !== "tailorApproved")
      return yield* Effect.die(new Error(`Application ${application} has no approved CV.`));
    return approved.file;
  });

const packData = (folder: string, application: number) =>
  Effect.gen(function* () {
    const job = yield* recordedJob(folder, application);
    const cv = yield* approvedFile(application);
    const saved = yield* listSavedAnswers;
    const savedAnswers = saved.map(({ question, answer }) => ({ question, answer }));
    const told = yield* toldAfterSite(folder, application);
    return { job, cv, savedAnswers, ...told };
  });

const emailData = (folder: string, application: number) =>
  Effect.gen(function* () {
    const job = yield* recordedJob(folder, application);
    const cv = yield* approvedFile(application);
    const told = yield* toldAfterSite(folder, application);
    return { job, cv, ...told };
  });

/**
 * The prepared-pack turn for a job-board-only application (PRD, Journey C1). It reads what it
 * tells the agent once it is at work, as the reader may take seconds on the saved questions.
 */
export function packTurnScope(next: NextTurns, application: number, link: string): TurnScope {
  const tools = ({ run }: TurnTools) =>
    startPackTools({ folder: next.folder, run }, () => next.changed(application));
  const turn = async (signal: AbortSignal) => {
    const data = await next.workspace(packData(next.folder, application));
    const handed = await savedForAgent(data.savedAnswers, signal);
    // An answer the person removed or changed while the reader read is not told.
    const savedAnswers = stillSaved(handed, await next.workspace(listSavedAnswers));
    return packTurn({ ...data, savedAnswers }, signal);
  };
  return { application, link, turn, tools };
}

/** The email-draft turn for an email-only application (PRD, Journey C2). */
export async function emailTurnScope(
  next: NextTurns,
  application: number,
  link: string,
): Promise<TurnScope> {
  const data = await next.workspace(emailData(next.folder, application));
  const tools = ({ run }: TurnTools) =>
    startEmailTools({ folder: next.folder, run }, () => next.changed(application));
  return { application, link, turn: emailTurn(data), tools };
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
  const draft = await workspace(latestEmailDraft(id));
  if (draft === undefined) throw new Error(`Application ${id} has no saved email draft.`);
  const { url, bodyOmitted } = mailtoUrl(draft);
  const bodyCopied = bodyOmitted && copyText !== undefined;
  if (bodyCopied) await copyText(draft.body);
  await openExternal(url);
  return { bodyCopied };
}
