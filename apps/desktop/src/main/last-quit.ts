// What the last quit, crash or lost power left half done in the workspace, settled as the app starts.
import { dirname } from "node:path";
import { endHeldForms, noteClosedPages } from "@applycalm/core/closed-pages";
import { sweepOriginals } from "@applycalm/core/cv-originals";
import { putBackKept, wipeDeleted } from "@applycalm/core/delete";
import { endWorkingRuns, type GoesOn, goesOn } from "@applycalm/core/resume";
import { endSideQuestions } from "@applycalm/core/side-chat";
import { recoverApprovals } from "./cv-recover.ts";
import { putDamagedAway } from "./empty-start.ts";
import { clearDownloading, downloadingIn, keepWhole } from "./downloads.ts";
import { fileWriters } from "./file-writers.ts";
import type { HeldJournal } from "./held-journal.ts";
import { markDrafts } from "./job-stash.ts";
import { watchSettling } from "./settle-watch.ts";
import type { Telling } from "./telling.ts";
import { isRestoreTried, keepRestored } from "./workspace-restore.ts";
import type { Workspace } from "./workspace.ts";
import type { Settings } from "../shared/settings.ts";

interface LastQuit {
  readonly workspace: Workspace;
  readonly folder: string;
  readonly journal: HeldJournal;
  /** Reports what could not be settled. */
  readonly failed: (error: unknown) => void;
}

/**
 * Puts back the files a delete set aside when their application is still there. When one cannot go
 * back, it answers no, and everything set aside stays where it is.
 */
async function putsBack({ workspace, folder, failed }: Omit<LastQuit, "journal">) {
  try {
    await workspace(putBackKept(folder, downloadingIn(folder)));
    return true;
  } catch (error) {
    failed(error);
    return false;
  }
}

/** Runs before the page asks for anything, and answers which applications go on by themselves. */
export async function settleLastQuit({
  workspace,
  folder,
  journal,
  failed,
}: LastQuit): Promise<readonly GoesOn[]> {
  // First, so each step below finds the files.
  const back = await putsBack({ workspace, folder, failed });
  // A run the app left at work when it last quit has no turn any more.
  await workspace(endWorkingRuns);
  await workspace(endSideQuestions);
  // How a form ended that the database would not take. It follows its run's end.
  const unsent = await journal.replay(workspace, failed);
  // The page of each form that waited as ready, or for Send it, went with the app.
  await workspace(noteClosedPages);
  await workspace(endHeldForms(unsent));
  // An approval a lost power cut off leaves the CV files of before it set aside.
  for (const error of await workspace(recoverApprovals(folder))) failed(error);
  // A file that came whole and was not kept yet is kept now.
  const unread = await keepWhole({ workspace, folder }, failed);
  // A download left half saved is not kept, nor what a delete set aside.
  if (back) await clearDownloading(folder, unread, failed).catch(failed);
  // The app may have closed on a delete before its words left the database and the drafts.
  await workspace(wipeDeleted).catch(failed);
  await markDrafts({ workspace, folder, writers: fileWriters }).catch(failed);
  // It may have closed too between a CV's removal and its own file's.
  await workspace(sweepOriginals(folder)).catch(failed);
  const going = await workspace(goesOn);
  // A workspace just restored works, as every step above ran on it. Work is back, so the person has
  // no more to hear of one they left for an empty one, which Your data still shows.
  const data = dirname(folder);
  const restored = isRestoreTried(data);
  keepRestored(data);
  if (restored) await putDamagedAway(data).catch(failed);
  return going;
}

/**
 * Settles what the last quit left, as `settleLastQuit` does. What waits on the person by then is
 * told of by the page alone, and an application quiet for the days chosen settles from now on.
 */
export async function settleStart(
  last: LastQuit,
  tell: Pick<Telling, "seen" | "changed">,
  settings: () => Settings,
): Promise<readonly GoesOn[]> {
  const going = await settleLastQuit(last);
  await tell.seen().catch(last.failed);
  watchSettling({ ...last, settings, changed: tell.changed });
  return going;
}
